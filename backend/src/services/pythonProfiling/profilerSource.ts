import { PYTHON_RUNTIME_SOURCE } from "../pythonRunner/pythonRuntimeSource";

export const PYTHON_PROFILER_SOURCE = String.raw`import gc
import tracemalloc


def make_error(error):
    return {
        "type": type(error).__name__,
        "message": safe_message(error),
        "traceback": traceback.format_exc()[:MAX_TRACEBACK_CHARS],
    }


class LineProfiler:
    def __init__(self, filename):
        self.filename = os.path.abspath(filename)
        self.stack = []
        self.last_ns = 0
        self.enabled = False
        self.hits = {}
        self.self_time = {}

    def add(self, line, delta):
        if delta < 0:
            delta = 0

        self.self_time[line] = self.self_time.get(line, 0) + delta

    def flush(self, now):
        if self.stack:
            line = self.stack[-1]["line"]

            if line is not None:
                self.add(line, now - self.last_ns)

        self.last_ns = now

    def start(self):
        self.last_ns = time.perf_counter_ns()
        self.enabled = True
        sys.settrace(self)

    def stop(self):
        now = time.perf_counter_ns()
        self.flush(now)
        self.enabled = False
        sys.settrace(None)

    def __call__(self, frame, event, arg):
        if not self.enabled or os.path.abspath(frame.f_code.co_filename) != self.filename:
            return None

        now = time.perf_counter_ns()

        if event == "call":
            self.flush(now)
            self.stack.append({"line": None})
        elif event == "line":
            if self.stack:
                top = self.stack[-1]
                line = top["line"]

                if line is not None:
                    self.add(line, now - self.last_ns)

                top["line"] = frame.f_lineno
                self.last_ns = now

            self.hits[frame.f_lineno] = self.hits.get(frame.f_lineno, 0) + 1
        elif event == "return":
            if self.stack:
                top = self.stack.pop()
                line = top["line"]

                if line is not None:
                    self.add(line, now - self.last_ns)

                self.last_ns = now

        return self

    def metrics(self):
        return [
            {
                "line": line,
                "hits": hits,
                "selfTimeNs": int(self.self_time.get(line, 0)),
            }
            for line, hits in sorted(self.hits.items())
        ]


def load_instrumenter(workspace):
    path = os.path.join(workspace, "instrumenter.py")
    spec = importlib.util.spec_from_file_location("zheta_profiling_instrumenter", path)

    if spec is None or spec.loader is None:
        raise ImportError("could not load the block-map builder")

    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def call_function(function, arguments):
    try:
        return function(*arguments), None
    except BaseException as error:
        return None, make_error(error)


def main():
    with open(sys.argv[1], "r", encoding="utf-8") as handle:
        payload = json.load(handle)

    workspace = os.getcwd()
    result_path = payload["resultPath"]
    phase = payload["phase"]
    limits = payload.get("limits", {})
    max_blocks = int(payload.get("maxBlocks", 2000))
    result = {
        "phase": phase,
        "status": "exception",
        "callDurationNs": 0,
    }
    block_map = None

    try:
        with open(payload["codePath"], "r", encoding="utf-8", newline="") as handle:
            source = handle.read()

        if phase == "profiling":
            try:
                instrumenter = load_instrumenter(workspace)
                block_map = instrumenter.build_block_map(source, max_blocks)
                result["blockMap"] = block_map
            except BaseException as error:
                result["blockMapError"] = make_error(error)

        install_resource_limits(limits)
        stdlib_roots = {os.path.abspath(os.path.dirname(os.__file__))}
        install_audit_hook(workspace, stdlib_roots)
        sys.path.insert(0, workspace)

        module_name = "zheta_profiled_%s" % os.urandom(8).hex()
        module = create_module(module_name, payload["codePath"])
        function = getattr(module, payload["functionName"])
        arguments = payload.get("args") or []

        if phase == "memory":
            gc.collect()
            tracemalloc.start()
            started_ns = time.perf_counter_ns()

            try:
                actual, error = call_function(function, arguments)
            finally:
                duration_ns = max(0, time.perf_counter_ns() - started_ns)
                current_bytes, peak_bytes = tracemalloc.get_traced_memory()
                tracemalloc.stop()

            result["callDurationNs"] = int(duration_ns)
            result["memory"] = {
                "currentTracedBytes": int(current_bytes),
                "peakTracedBytes": int(peak_bytes),
            }
        elif phase == "profiling":
            profiler = LineProfiler(payload["codePath"])
            profiler.start()
            started_ns = time.perf_counter_ns()

            try:
                actual, error = call_function(function, arguments)
            finally:
                duration_ns = max(0, time.perf_counter_ns() - started_ns)
                profiler.stop()

            result["callDurationNs"] = int(duration_ns)
            result["lineMetrics"] = profiler.metrics()
        else:
            started_ns = time.perf_counter_ns()

            try:
                actual, error = call_function(function, arguments)
            finally:
                duration_ns = max(0, time.perf_counter_ns() - started_ns)

            result["callDurationNs"] = int(duration_ns)

        if error is None:
            try:
                ensure_serializable(actual)
                result["actualOutput"] = actual
                result["status"] = "success"
            except BaseException as serialization_error:
                result["status"] = "exception"
                result["error"] = make_error(serialization_error)
        else:
            result["status"] = "exception"
            result["error"] = error
    except BaseException as error:
        result["status"] = "exception"
        result["error"] = make_error(error)

    try:
        write_result(result_path, result)
    except BaseException:
        pass


if __name__ == "__main__":
    main()
`;

export const PYTHON_PROFILING_HARNESS_SOURCE = String.raw`${PYTHON_RUNTIME_SOURCE}

${PYTHON_PROFILER_SOURCE}
`;
