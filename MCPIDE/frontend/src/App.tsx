import { useEffect } from "react";


import { Allotment } from "allotment";


import "allotment/dist/style.css";





import ActivityBar from "./layout/ActivityBar";


import StatusBar from "./layout/StatusBar";


import Explorer from "./modules/explorer/Explorer";


import EditorArea from "./modules/editor/EditorArea";


import AgentPanel from "./modules/agent/AgentPanel";


import TerminalPanel from "./modules/terminal/TerminalPanel";





import { useStore } from "./store/useStore";


import { api } from "./services/api";


import { wsClient } from "./services/ws";


import styles from "./App.module.css";





export default function App() {


  const {


    sidebarView,


    sidebarOpen,


    bottomPanel,


    bottomPanelOpen,


    setHealth,


    setTree,


    addMessage,


    updateMessage,


    messages,


  } = useStore();



  // Initial health check + fallback polling (WebSocket broadcasts handle real-time updates)

  useEffect(() => {

    const poll = async () => {

      try {

        const h = await api.health();

        setHealth(h);

      } catch {}

    };

    poll();

    // Fallback polling at lower frequency — WebSocket health.update handles real-time

    const iv = setInterval(poll, 30000);

    return () => clearInterval(iv);

  }, [setHealth]);





  useEffect(() => {


    (async () => {


      try {


        const ws = await api.getWorkspace();


        if (ws.workspace_path) {


          const t = await api.getTree();


          useStore.getState().setWorkspace(ws.workspace_path, t.tree);


        }


      } catch {}


      try {


        const d = await api.listTasks();


        const existing = useStore.getState().messages;


        if (existing.length > 0) return;





        const sorted = [...(d.completed || [])].sort((a, b) =>


          (a.created_at ?? "").localeCompare(b.created_at ?? "")


        );


        for (const t of sorted) {


          addMessage({


            id: crypto.randomUUID(),


            role: "user",


            content: t.original_input ?? t.original_content ?? t.content ?? "",


            taskId: t.task_id,


            time: t.created_at ?? new Date().toISOString(),


          });


          addMessage({


            id: crypto.randomUUID(),


            role: "assistant",


            content: t.result ?? "",


            taskId: t.task_id,


            time: t.completed_at ?? new Date().toISOString(),


          });


        }


      } catch {}


    })();


  }, []);





  useEffect(() => {


    wsClient.connect();


    const unsub = wsClient.on((evt) => {


      if (evt.event === "task.done") {


        const taskId = evt.payload.task_id as string;


        const result = evt.payload.result as string;


        const msgs = useStore.getState().messages;


        const pending = msgs.find(


          (m) => m.role === "pending" && m.taskId === taskId


        );


        if (pending) {


          updateMessage(pending.id, {


            role: "assistant",


            content: result,


            time: evt.ts,


          });


        }


        api.getTree().then((t) => setTree(t.tree)).catch(() => {});


      }


      // Handle real-time health updates from server


      if (evt.event === "health.update") {


        setHealth(evt.payload as unknown as import("./services/api").HealthData);


      }


    });


    return () => {


      unsub();


      wsClient.disconnect();


    };


  }, []);





  const renderSidebar = () => {


    switch (sidebarView) {


      case "explorer":


        return <Explorer />;


      case "agent":


        return <AgentPanel />;


      default:


        return (


          <div className={styles.sidebarPlaceholder}>搜索功能开发中…</div>


        );


    }


  };





  const renderBottomPanel = () => {


    switch (bottomPanel) {


      case "agent":


        return <AgentPanel />;


      case "terminal":


        return <TerminalPanel />;


      default:


        return <AgentPanel />;


    }


  };





  return (


    <div className={styles.shell}>


      <div className={styles.body}>


        <ActivityBar />


        <Allotment proportionalLayout={false}>


          {sidebarOpen && (


            <Allotment.Pane preferredSize={240} minSize={180} maxSize={420}>


              {renderSidebar()}


            </Allotment.Pane>


          )}


          <Allotment.Pane>


            <Allotment vertical proportionalLayout={false}>


              <Allotment.Pane>


                <EditorArea />


              </Allotment.Pane>


              {bottomPanelOpen && (


                <Allotment.Pane preferredSize={200} minSize={100}>


                  <div className={styles.panelWrap}>


                    <div className={styles.panelHeader}>


                      {(["agent", "terminal"] as const).map((p) => (


                        <button


                          key={p}


                          onClick={() => useStore.getState().setBottomPanel(p)}


                          className={`${styles.panelTab} ${


                            bottomPanel === p


                              ? styles.panelTabActive


                              : styles.panelTabInactive


                          }`}


                        >


                          {p === "agent" ? "对话" : "终端"}


                        </button>


                      ))}


                    </div>


                    <div className={styles.panelBody}>


                      {renderBottomPanel()}


                    </div>


                  </div>


                </Allotment.Pane>


              )}


            </Allotment>


          </Allotment.Pane>


        </Allotment>


      </div>


      <StatusBar />


    </div>


  );


}


