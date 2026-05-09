"""Regression test — verifies all old and new API paths work correctly."""

import json

import urllib.request




BASE = "http://127.0.0.1:8765"

results = []





def get(path):

    r = urllib.request.urlopen(f"{BASE}{path}")

    return r.status, json.loads(r.read().decode())





def post(path, data):

    body = json.dumps(data).encode()

    req = urllib.request.Request(

        f"{BASE}{path}", data=body,

        headers={"Content-Type": "application/json"},

    )

    r = urllib.request.urlopen(req)

    return r.status, json.loads(r.read().decode())








# 1. Health (old path)

code, d = get("/health")

results.append(("GET /health", code, "ok" if d["status"] == "ok" else "FAIL"))



# 2. Health (new path)

code, d = get("/api/runtime/health")

results.append(("GET /api/runtime/health", code, "ok" if d["status"] == "ok" else "FAIL"))



# 3. Post task (old path)

code, d = post("/task", {"content": "test task via old path"})

tid = d["task_id"]

results.append(("POST /task", code, f"task_id={tid}"))



# 4. Post task (new path)

code, d = post("/api/tasks", {"content": "test task via new path"})

tid2 = d["task_id"]

results.append(("POST /api/tasks", code, f"task_id={tid2}"))



# 5. Get result (old path)

code, d = get(f"/result/{tid}")

results.append(("GET /result/{{id}}", code, d.get("status", "")))



# 6. Get result (new path)

code, d = get(f"/api/tasks/{tid2}")

results.append(("GET /api/tasks/{{id}}", code, d.get("status", "")))



# 7. List tasks (old path)

code, d = get("/tasks")

results.append(("GET /tasks", code, f"pending={len(d['pending'])}"))



# 8. List tasks (new path)

code, d = get("/api/tasks")

results.append(("GET /api/tasks", code, f"pending={len(d['pending'])}"))

# 9. Workspace set (old path)
code, d = post("/workspace", {"path": "F:/zhuomian/MCPIDE"})
results.append(("POST /workspace", code, d.get("status", "")))

# 10. Workspace get (old path)

code, d = get("/workspace")

results.append(("GET /workspace", code, "has path" if d["workspace_path"] else "FAIL"))



# 11. Workspace tree (old path)

code, d = get("/workspace/tree")

results.append(("GET /workspace/tree", code, f"items={len(d['tree'])}"))



# 12. Workspace file (old path)

code, d = get("/workspace/file?path=requirements.txt")

results.append(("GET /workspace/file", code, "ok" if "fastapi" in d["content"] else "FAIL"))



# 13. Workspace (new paths)

code, d = get("/api/workspaces/current")

results.append(("GET /api/workspaces/current", code, "ok"))



code, d = get("/api/workspaces/tree")

results.append(("GET /api/workspaces/tree", code, f"items={len(d['tree'])}"))



print("=" * 62)

print("  REGRESSION TEST RESULTS")

print("=" * 62)

all_ok = True

for name, code, detail in results:

    status = "PASS" if code == 200 else "FAIL"

    if status == "FAIL":

        all_ok = False

    print(f"  [{status}] {name:37s} -> {code} {detail}")

print("=" * 62)

print(f"  Overall: {'ALL PASSED' if all_ok else 'SOME FAILED'}")

print("=" * 62)

