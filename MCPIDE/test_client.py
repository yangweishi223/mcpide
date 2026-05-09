"""

MCP Task Bridge — 端到端测试脚本

================================

用法：

  python test_client.py                 # 运行所有测试

  python test_client.py --task "问题"   # 发送单条自定义任务

  python test_client.py --watch         # 监控模式：持续显示队列状态



前置条件：

  1. start.bat 已启动服务器（端口 8765）

  2. VS Code Copilot 已粘贴激活提示词并开始循环

"""



import argparse

import json

import sys

import time



import httpx



BASE = "http://localhost:8765"

POLL_INTERVAL = 2    # 秒

POLL_TIMEOUT  = 300  # 最长等待结果的秒数





def post_task(content: str, metadata: dict | None = None) -> str:

    """投递任务，返回 task_id。"""

    resp = httpx.post(f"{BASE}/task", json={"content": content, "metadata": metadata or {}})

    resp.raise_for_status()

    data = resp.json()

    print(f"  [+] 已投递  task_id={data['task_id']}")

    return data["task_id"]





def wait_result(task_id: str, timeout: int = POLL_TIMEOUT) -> dict:

    """轮询结果直到完成或超时。"""

    deadline = time.time() + timeout

    dots = 0

    while time.time() < deadline:

        resp = httpx.get(f"{BASE}/result/{task_id}")

        if resp.status_code == 200:

            data = resp.json()

            if data.get("status") != "pending":

                print()

                return data

        print(".", end="", flush=True)

        dots += 1

        if dots % 30 == 0:

            print(f" ({dots * POLL_INTERVAL}s)")

        time.sleep(POLL_INTERVAL)

    print()

    raise TimeoutError(f"task_id={task_id} 在 {timeout}s 内未收到结果")





def check_health() -> dict:

    resp = httpx.get(f"{BASE}/health")

    resp.raise_for_status()

    return resp.json()





def print_result(task_id: str, result: dict):

    print(f"\n  ┌─ 结果 [{task_id}] {'─' * 40}")

    print(f"  │  完成时间: {result.get('completed_at', 'N/A')}")

    print(f"  │  原始内容: {result.get('original_content', '')[:80]}")

    print(f"  └─ 结果内容:\n")

    print(f"     {result.get('result', '').replace(chr(10), chr(10) + '     ')}")

    print()





# ──────────────────────────────────────────────────────────────────

# 测试用例

# ──────────────────────────────────────────────────────────────────



def test_simple_query():

    """测试1：简单问答任务"""

    print("\n[TEST 1] 简单问答")

    task_id = post_task("请用一句话解释什么是 MCP（Model Context Protocol）")

    result = wait_result(task_id)

    print_result(task_id, result)

    assert result.get("result"), "结果不应为空"

    print("  ✓ 通过")





def test_file_write():

    """测试2：文件写入任务（Copilot 使用内置文件工具）"""

    print("\n[TEST 2] 文件写入")

    instruction = json.dumps({

        "action": "write_file",

        "path": "f:/zhuomian/MCPIDE/output/hello.py",

        "content": "# 由 Copilot 通过 MCP 任务创建\nprint('Hello from MCP task loop!')\n",

    }, ensure_ascii=False)

    task_id = post_task(instruction, metadata={"action": "write_file"})

    result = wait_result(task_id)

    print_result(task_id, result)

    print("  ✓ 通过")





def test_code_generation():

    """测试3：代码生成任务"""

    print("\n[TEST 3] 代码生成")

    task_id = post_task(

        "请编写一个 Python 函数 fibonacci(n)，返回斐波那契数列前 n 项，"

        "要求使用生成器实现，并附带类型注解和 docstring。"

    )

    result = wait_result(task_id)

    print_result(task_id, result)

    assert result.get("result"), "结果不应为空"

    print("  ✓ 通过")





def test_batch_tasks():

    """测试4：批量任务（3 个同时投递，按序完成）"""

    print("\n[TEST 4] 批量任务（3条）")

    questions = [

        "Python 中 asyncio.Queue 和 queue.Queue 的区别是什么？",

        "请列出 REST API 设计的 5 条最佳实践",

        "用一段话描述 Server-Sent Events（SSE）的工作原理",

    ]

    task_ids = [post_task(q) for q in questions]

    print(f"  已投递 {len(task_ids)} 个任务，等待全部完成...")



    results = []

    for tid in task_ids:

        r = wait_result(tid)

        results.append(r)

        print_result(tid, r)



    assert len(results) == 3, "应收到3个结果"

    print("  ✓ 批量测试通过")





def watch_mode():

    """监控模式：持续显示服务器和 Copilot 会话状态。"""

    print("监控模式（Ctrl+C 退出）\n")

    try:

        while True:

            try:

                h = check_health()

                alive = "✓ 存活" if h.get("session_alive") else "✗ 未激活/超时"

                print(

                    f"\r  会话:{alive}  心跳:{h['heartbeat_count']}次  "

                    f"队列:{h['queue_depth']}  已完成:{h['completed_results']}  "

                    f"上次心跳:{(h.get('last_heartbeat_at') or 'N/A')[:19]}",

                    end="",

                    flush=True,

                )

            except Exception as e:

                print(f"\r  [错误] 无法连接服务器: {e}", end="", flush=True)

            time.sleep(3)

    except KeyboardInterrupt:

        print("\n已退出监控模式")





# ──────────────────────────────────────────────────────────────────

# 入口

# ──────────────────────────────────────────────────────────────────



def main():

    parser = argparse.ArgumentParser(description="MCP Task Bridge 测试客户端")

    parser.add_argument("--task", help="发送单条自定义任务内容")

    parser.add_argument("--watch", action="store_true", help="进入监控模式")

    parser.add_argument("--test", choices=["1", "2", "3", "4", "all"], default="all",

                        help="运行指定测试（默认 all）")

    args = parser.parse_args()



    # 先检查服务器是否可达

    try:

        h = check_health()

        print(f"服务器正常 | 队列深度: {h['queue_depth']} | "

              f"Copilot 会话: {'存活' if h['session_alive'] else '未激活'}")

    except Exception as e:

        print(f"[错误] 无法连接服务器 {BASE}: {e}")

        print("请先运行 start.bat 启动服务器")

        sys.exit(1)



    if args.watch:

        watch_mode()

        return



    if args.task:

        print(f"\n发送自定义任务: {args.task[:80]}")

        task_id = post_task(args.task)

        result = wait_result(task_id)

        print_result(task_id, result)

        return



    # 运行测试

    tests = {

        "1": test_simple_query,

        "2": test_file_write,

        "3": test_code_generation,

        "4": test_batch_tasks,

    }



    if args.test == "all":

        selected = list(tests.values())

    else:

        selected = [tests[args.test]]



    passed = 0

    for fn in selected:

        try:

            fn()

            passed += 1

        except TimeoutError as e:

            print(f"\n  [超时] {e}")

            print("  请确认 Copilot 会话已激活并在运行循环")

        except Exception as e:

            print(f"\n  [失败] {e}")



    print(f"\n{'=' * 45}")

    print(f"  测试完成: {passed}/{len(selected)} 通过")

    print(f"{'=' * 45}")





if __name__ == "__main__":

    main()

