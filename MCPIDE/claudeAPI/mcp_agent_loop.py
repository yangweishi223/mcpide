import requests
import logging
import time
import signal

BASE_URL = "http://127.0.0.1:8001"
HEARTBEAT_URL = f"{BASE_URL}/bridge/agent/heartbeat"
WAIT_URL = f"{BASE_URL}/bridge/agent/wait"
SUBMIT_URL = f"{BASE_URL}/bridge/agent/submit"

logging.basicConfig(
    level=logging.INFO,
    format="[%(asctime)s] %(levelname)s: %(message)s"
)
logger = logging.getLogger("mcp_agent")
stop_flag = False

def signal_handler(sig, frame):
    global stop_flag
    logger.info("收到退出信号，准备退出...")
    stop_flag = True

signal.signal(signal.SIGINT, signal_handler)
signal.signal(signal.SIGTERM, signal_handler)

def parse_user_message(content):
    if not content:
        return ""
    if "[user]:" in content:
        return content.split("[user]:", 1)[1].strip()
    return content.strip()

def generate_response(user_msg):
    if not user_msg:
        return "收到消息，内容为空。"
    return f"已收到: {user_msg}"

def main():
    logger.info("=== claudeAPI Bridge MCP Agent 启动 ===")
    logger.info(f"服务: {BASE_URL}")
    
    session = requests.Session()
    loop_count = 0
    
    while not stop_flag:
        loop_count += 1
        try:
            # 1. Heartbeat
            try:
                resp = session.post(HEARTBEAT_URL, timeout=5)
                hb_data = resp.json()
                hb_count = hb_data.get("heartbeat_count", 0)
                logger.info(f"✓ Heartbeat #{hb_count}")
            except Exception as e:
                logger.error(f"✗ Heartbeat: {e}")
                time.sleep(2)
                continue

            # 2. Wait for task
            try:
                resp = session.get(WAIT_URL, params={"timeout": 30}, timeout=35)
                task_data = resp.json()
            except Exception as e:
                logger.error(f"✗ wait: {e}")
                time.sleep(2)
                continue

            status = task_data.get("status")
            if status == "idle":
                logger.debug("队列无任务，继续...")
                continue

            if status != "task":
                logger.warning(f"未知状态: {status}")
                continue

            task_id = task_data.get("task_id")
            content = task_data.get("content", "")
            logger.info(f"📨 收到任务: {task_id}")

            # 4. 解析用户消息
            user_msg = parse_user_message(content)
            logger.info(f"  用户: {user_msg}")

            # 5. 生成回复
            response_text = generate_response(user_msg)

            # 6. Submit
            try:
                payload = {"task_id": task_id, "result": response_text}
                resp = session.post(SUBMIT_URL, json=payload, timeout=10)
                logger.info(f"✓ 提交成功: {task_id}")
            except Exception as e:
                logger.error(f"✗ 提交失败: {e}")
                time.sleep(2)
                continue

        except KeyboardInterrupt:
            break
        except Exception as e:
            logger.exception(f"循环异常: {e}")
            time.sleep(2)

    logger.info("=== Agent 已安全退出 ===")

if __name__ == "__main__":
    main()
