import { useStore } from "../store/useStore";


import styles from "./StatusBar.module.css";





export default function StatusBar() {


  const health = useStore((s) => s.health);


  const workspacePath = useStore((s) => s.workspacePath);


  const tabs = useStore((s) => s.tabs);


  const lastError = useStore((s) => s.lastError);


  const setLastError = useStore((s) => s.setLastError);


  const dirtyCount = tabs.filter((t) => t.dirty).length;





  return (


    <div className={styles.bar}>


      <div className={styles.left}>


        <span className={styles.item}>


          <span


            className={styles.dot}


            style={{ background: health?.session_alive ? "var(--success)" : "var(--warning)" }}


          />


          {health?.session_alive ? "Cursor Agent 已连接" : "Cursor Agent 未连接"}


        </span>


        {health && (


          <span className={styles.item}>


            队列 {health.queue_depth} | 心跳 {health.heartbeat_count} | 完成 {health.completed_results}


          </span>


        )}


        {lastError && (


          <span


            className={styles.item}


            style={{ color: "var(--error, #f44)", cursor: "pointer" }}


            title="点击清除错误"


            onClick={() => setLastError(null)}


          >


            ⚠ {lastError}


          </span>


        )}


      </div>


      <div className={styles.right}>


        {dirtyCount > 0 && <span className={styles.item}>{dirtyCount} 未保存</span>}


        {workspacePath && (


          <span className={styles.item} title={workspacePath}>


            {workspacePath}


          </span>


        )}


      </div>


    </div>


  );


}


