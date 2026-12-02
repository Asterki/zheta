import { PYTHON_RUNTIME_SOURCE } from "./pythonRuntimeSource";

export const PYTHON_HARNESS_SOURCE = String.raw`${PYTHON_RUNTIME_SOURCE}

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
