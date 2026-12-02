export const PYTHON_HARNESS_SOURCE = String.raw`import importlib.util
import json
import os
import sys
import time
import traceback

MAX_TRACEBACK_CHARS = 4000

DENIED_MODULES = {
    "ctypes",
    "_ctypes",
    "cffi",
    "_cffi_backend",
    "socket",
    "_socket",
    "subprocess",
    "_posixsubprocess",
    "multiprocessing",
    "_multiprocessing",
    "pty",
    "sqlite3",
    "_sqlite3",
    "dbm",
    "_dbm",
    "_gdbm",
    "shelve",
    "_ssl",
    "nt",
    "_winapi",
    "winreg",
    "_winreg",
    "webbrowser",
}

DENIED_EVENTS = {
    "os.system",
    "os.exec",
    "os.spawn",
    "os.posix_spawn",
    "os.fork",
    "os.forkpty",
    "os.startfile",
    "subprocess.Popen",
}

WRITE_EVENTS = {
    "os.remove",
    "os.rename",
    "os.mkdir",
    "os.rmdir",
    "os.chmod",
    "os.chown",
    "os.link",
    "os.symlink",
    "os.truncate",
    "os.utime",
}

READ_DIRECTORY_EVENTS = {"os.listdir", "os.scandir"}


def safe_message(error):
    try:
        return str(error)
    except BaseException:
        return "<unprintable error>"


def is_inside(path, root):
    try:
        candidate = os.path.abspath(path)
    except (TypeError, ValueError):
        return False

    normalized_root = os.path.abspath(root)
    return candidate == normalized_root or candidate.startswith(normalized_root + os.sep)


def to_text(value):
    try:
        text = os.fspath(value)
    except TypeError:
        return None

    if isinstance(text, bytes):
        return text.decode("utf-8", "replace")

    return text


def install_resource_limits(limits):
    try:
        import resource
    except ImportError:
        return

    memory_bytes = int(limits.get("memoryLimitMb", 128)) * 1024 * 1024
    timeout_ms = int(limits.get("timeoutMs", 3000))
    cpu_seconds = max(1, int((timeout_ms + 999) / 1000) + 1)
    max_processes = int(limits.get("maxProcesses", 16))
    file_size = max(8 * 1024 * 1024, int(limits.get("maxOutputBytes", 16384)) * 4)
    settings = (
        ("RLIMIT_AS", memory_bytes),
        ("RLIMIT_CPU", cpu_seconds),
        ("RLIMIT_NPROC", max_processes),
        ("RLIMIT_FSIZE", file_size),
        ("RLIMIT_NOFILE", 64),
    )

    for name, value in settings:
        identifier = getattr(resource, name, None)

        if identifier is None:
            continue

        try:
            resource.setrlimit(identifier, (value, value))
        except (ValueError, OSError):
            pass


def install_audit_hook(workspace, stdlib_roots):
    def audit(event, args):
        if event == "import":
            module_name = str(args[0]) if args else ""
            root_name = module_name.split(".")[0]

            if root_name in DENIED_MODULES:
                raise ImportError("module '%s' is disabled by the runner" % module_name)

            return

        if event == "open":
            path = args[0] if args else None

            if path is None or isinstance(path, int):
                return

            text = to_text(path)

            if text is None:
                return

            mode = args[1] if len(args) > 1 else None
            flags = args[2] if len(args) > 2 else 0

            if mode is None:
                write_flags = (
                    getattr(os, "O_WRONLY", 0)
                    | getattr(os, "O_RDWR", 0)
                    | getattr(os, "O_CREAT", 0)
                    | getattr(os, "O_TRUNC", 0)
                    | getattr(os, "O_APPEND", 0)
                )
                is_write = bool(int(flags) & write_flags)
            else:
                is_write = any(flag in str(mode) for flag in ("w", "a", "x", "+"))

            if is_write:
                if not is_inside(text, workspace):
                    raise PermissionError("writes outside the runner workspace are blocked")

                return

            if not is_inside(text, workspace) and not any(
                is_inside(text, root) for root in stdlib_roots
            ):
                raise PermissionError("reads outside the runner workspace are blocked")

            return

        if event.startswith("socket.") or event.startswith("ctypes."):
            raise PermissionError("network and native library access are blocked")

        if event in DENIED_EVENTS:
            raise PermissionError("process creation is blocked")

        if event in WRITE_EVENTS:
            for value in args:
                text = to_text(value)

                if text is None:
                    continue

                if not is_inside(text, workspace):
                    raise PermissionError(
                        "filesystem changes outside the runner workspace are blocked"
                    )

            return

        if event in READ_DIRECTORY_EVENTS:
            text = to_text(args[0] if args else ".")

            if text is None:
                return

            if not is_inside(text, workspace) and not any(
                is_inside(text, root) for root in stdlib_roots
            ):
                raise PermissionError("directory listings outside the runner workspace are blocked")

    sys.addaudithook(audit)


def ensure_serializable(value):
    json.dumps(
        value,
        sort_keys=True,
        ensure_ascii=False,
        allow_nan=False,
        separators=(",", ":"),
    )


def load_solution(code_path):
    module_name = "zheta_user_solution"
    spec = importlib.util.spec_from_file_location(module_name, code_path)

    if spec is None or spec.loader is None:
        raise ImportError("could not load the submitted code")

    module = importlib.util.module_from_spec(spec)
    sys.modules[module_name] = module
    spec.loader.exec_module(module)
    return module


def write_result(result_path, result):
    with open(result_path, "w", encoding="utf-8") as handle:
        json.dump(result, handle, ensure_ascii=False, allow_nan=False)


def main():
    with open(sys.argv[1], "r", encoding="utf-8") as handle:
        payload = json.load(handle)

    workspace = os.getcwd()
    result_path = payload["resultPath"]
    limits = payload.get("limits", {})
    started = time.perf_counter()
    result = {
        "status": "exception",
        "durationMs": 0.0,
    }

    try:
        install_resource_limits(limits)
        stdlib_roots = {os.path.abspath(os.path.dirname(os.__file__))}
        install_audit_hook(workspace, stdlib_roots)
        sys.path.insert(0, workspace)

        try:
            module = load_solution(payload["codePath"])
            function = getattr(module, payload["functionName"])
            arguments = payload.get("args") or []
            actual = function(*arguments)
            ensure_serializable(actual)
            result["actualOutput"] = actual
            result["status"] = "success"
        except BaseException as error:
            result["status"] = "exception"
            result["error"] = {
                "type": type(error).__name__,
                "message": safe_message(error),
                "traceback": traceback.format_exc()[:MAX_TRACEBACK_CHARS],
            }
    except BaseException as error:
        result["status"] = "exception"
        result["error"] = {
            "type": type(error).__name__,
            "message": safe_message(error),
            "traceback": traceback.format_exc()[:MAX_TRACEBACK_CHARS],
        }

    result["durationMs"] = max(0.0, (time.perf_counter() - started) * 1000.0)

    try:
        write_result(result_path, result)
    except BaseException:
        pass


if __name__ == "__main__":
    main()
`;
