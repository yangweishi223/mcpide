#!/usr/bin/env python3
"""claudeAPI 综合端点测试脚本"""
import httpx
import json
import sys

BASE = "http://127.0.0.1:9000"
PASS = 0
FAIL = 0

def test(name: str, method: str, path: str, **kwargs):
    global PASS, FAIL
    expected = kwargs.pop("expected_status", 200)
    try:
        r = getattr(httpx, method)(f"{BASE}{path}", timeout=10, **kwargs)
        ok = r.status_code == expected
        status = "✅" if ok else "❌"
        if ok:
            PASS += 1
        else:
            FAIL += 1
        body = r.text[:200] if r.text else "(empty)"
        print(f"  {status} {name}: {r.status_code} {body}")
        return r
    except Exception as e:
        FAIL += 1
        print(f"  ❌ {name}: EXCEPTION {e}")
        return None


print("=" * 60)
print("  claudeAPI 综合测试")
print("=" * 60)

# ========== 1. 基础端点 ==========
print("\n[1] 基础端点")
test("GET /health", "get", "/health")
test("GET /docs", "get", "/docs")
test("GET /openapi.json", "get", "/openapi.json")

# ========== 2. 模型列表 ==========
print("\n[2] 模型列表")
r = test("GET /v1/models", "get", "/v1/models")
if r:
    data = r.json()
    models = [m["id"] for m in data.get("data", [])]
    print(f"      模型: {models}")

test("GET /v1/models/claude-sonnet-4-20250514", "get", "/v1/models/claude-sonnet-4-20250514")
test("GET /v1/models/nonexistent", "get", "/v1/models/nonexistent", expected_status=404)

# ========== 3. Anthropic /v1/messages (无 API Key 应返回上游错误) ==========
print("\n[3] Anthropic /v1/messages")
anthropic_body = {
    "model": "claude-sonnet-4-20250514",
    "max_tokens": 10,
    "messages": [{"role": "user", "content": "Hello"}]
}
# 没有配置 ANTHROPIC_API_KEY，Anthropic 上游对缺失 x-api-key 返回 400
r = test(
    "POST /v1/messages (no upstream key)",
    "post",
    "/v1/messages",
    json=anthropic_body,
    headers={"content-type": "application/json"},
    expected_status=400  # Anthropic 返回 400: x-api-key header is required
)

# 测试无 body 的请求
test(
    "POST /v1/messages (empty body)",
    "post",
    "/v1/messages",
    content=b"{}",
    headers={"content-type": "application/json"},
    expected_status=400  # Anthropic 返回 400 for missing key
)

# ========== 4. OpenAI /v1/chat/completions ==========
print("\n[4] OpenAI /v1/chat/completions")
openai_body = {
    "model": "gpt-4",
    "messages": [{"role": "user", "content": "Hello"}],
    "max_tokens": 10
}
# 没有配置 OPENAI_API_KEY，OpenAI 返回 200 但 body 含 error (它的特殊行为)
r = test(
    "POST /v1/chat/completions (no upstream key)",
    "post",
    "/v1/chat/completions",
    json=openai_body,
    headers={"content-type": "application/json"},
    expected_status=200  # OpenAI 返回 200 with error in body
)

# ========== 5. Admin 端点 ==========
print("\n[5] Admin 端点")
r = test("GET /admin/stats", "get", "/admin/stats")
if r:
    stats = r.json()
    print(f"      统计: {json.dumps(stats, ensure_ascii=False)}")

r = test("GET /admin/keys", "get", "/admin/keys")
if r:
    keys = r.json()
    print(f"      Keys: {json.dumps(keys, ensure_ascii=False)}")

# ========== 6. 认证中间件测试 (当前 auth=disabled) ==========
print("\n[6] 认证中间件 (auth=disabled)")
# 因为没有配置 PROXY_API_KEYS, auth 是禁用的，所有请求应该通过
test("GET /health (无 auth header)", "get", "/health")
test("GET /v1/models (带假 auth)", "get", "/v1/models",
     headers={"Authorization": "Bearer fake-key"})

# ========== 7. 错误路由 ==========
print("\n[7] 错误处理")
test("GET /nonexistent", "get", "/nonexistent", expected_status=404)
test("GET /v1/nonexistent", "get", "/v1/nonexistent", expected_status=404)

# ========== 总结 ==========
print("\n" + "=" * 60)
print(f"  测试结果: {PASS} 通过, {FAIL} 失败, 共 {PASS+FAIL} 项")
print("=" * 60)

sys.exit(0 if FAIL == 0 else 1)
