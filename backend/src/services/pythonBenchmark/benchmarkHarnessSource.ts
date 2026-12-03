import { PYTHON_RUNTIME_SOURCE } from "../pythonRunner/pythonRuntimeSource";

export const PYTHON_BENCHMARK_HARNESS_SOURCE = String.raw`${PYTHON_RUNTIME_SOURCE}

import copy
import hashlib
import random


def canonical_hash(value):
    payload = json.dumps(
        value,
        sort_keys=True,
        ensure_ascii=False,
        allow_nan=False,
        separators=(",", ":"),
    )
    return hashlib.blake2b(payload.encode("utf-8"), digest_size=16).hexdigest()


def generate_value(size, seed, generator):
    kind = generator.get("kind")

    if kind == "integer":
        multiplier = int(generator.get("multiplier", 1))
        return int(size) * multiplier

    rng = random.Random(seed)

    if kind == "ascending-integers":
        return list(range(int(size)))

    if kind == "descending-integers":
        return list(range(int(size) - 1, -1, -1))

    if kind == "shuffled-integers":
        values = list(range(int(size)))
        rng.shuffle(values)
        return values

    if kind == "random-integers":
        raw_max = generator.get("maxValue")
        max_value = int(raw_max) if raw_max is not None else max(1, int(size))
        max_value = max(1, max_value)
        return [rng.randrange(0, max_value) for _ in range(int(size))]

    raise ValueError("unknown benchmark generator: %s" % (kind,))


def build_arguments(size, seed, generator):
    return [generate_value(size, seed, generator)]


def main():
    with open(sys.argv[1], "r", encoding="utf-8") as handle:
        payload = json.load(handle)

    workspace = os.getcwd()
    result_path = payload["resultPath"]
    limits = payload.get("limits", {})
    size = int(payload["size"])
    family_kind = payload["familyKind"]
    seed = int(payload["seed"])
    generator = payload["generator"]
    repetitions = int(payload["repetitions"])
    warmup_repetitions = int(payload["warmupRepetitions"])
    result = {
        "status": "exception",
        "size": size,
        "familyId": payload["familyId"],
        "familyKind": family_kind,
        "samples": [],
    }

    try:
        install_resource_limits(limits)
        stdlib_roots = {os.path.abspath(os.path.dirname(os.__file__))}
        install_audit_hook(workspace, stdlib_roots)
        sys.path.insert(0, workspace)

        module = load_solution(payload["codePath"])
        function = getattr(module, payload["functionName"])

        for warmup in range(warmup_repetitions):
            warmup_seed = seed + warmup if family_kind == "distinct" else seed
            arguments = copy.deepcopy(build_arguments(size, warmup_seed, generator))
            function(*arguments)

        measured_offset = warmup_repetitions if family_kind == "distinct" else 0

        for repetition in range(repetitions):
            sample_seed = (
                seed + measured_offset + repetition
                if family_kind == "distinct"
                else seed
            )
            preparation_started = time.perf_counter_ns()
            template = build_arguments(size, sample_seed, generator)
            input_hash = canonical_hash(template)
            arguments = copy.deepcopy(template)
            preparation_ns = max(0, time.perf_counter_ns() - preparation_started)

            started = time.perf_counter_ns()
            function(*arguments)
            duration_ns = max(0, time.perf_counter_ns() - started)

            result["samples"].append(
                {
                    "repetition": repetition,
                    "durationNs": duration_ns,
                    "preparationNs": preparation_ns,
                    "inputHash": input_hash,
                }
            )

        result["status"] = "success"
    except BaseException as error:
        result["status"] = "exception"
        result["error"] = {
            "type": type(error).__name__,
            "message": safe_message(error),
            "traceback": traceback.format_exc()[:MAX_TRACEBACK_CHARS],
        }

    try:
        write_result(result_path, result)
    except BaseException:
        pass


if __name__ == "__main__":
    main()
`;
