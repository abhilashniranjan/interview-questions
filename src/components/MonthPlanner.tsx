import React, { useEffect, useMemo, useRef, useState, type JSX } from "react";

// -------- types --------
type Category = "To Do" | "In Progress" | "Review" | "Completed";
type Task = {
  id: string;
  title: string;
  start: string; // ISO date string "yyyy-mm-dd"
  end: string; // ISO date string "yyyy-mm-dd"
  category: Category;
  color?: string;
};

// -------- helpers (date only) --------

const toISODate = (d: Date) =>
  `${d.getFullYear()}-${(d.getMonth() + 1).toString().padStart(2, "0")}-${d
    .getDate()
    .toString()
    .padStart(2, "0")}`;

const fromISO = (s: string) => new Date(s + "T00:00:00");

const toStart = (d: Date) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate());

const addDays = (d: Date, n: number) => {
  const dt = toStart(d);
  dt.setDate(dt.getDate() + n);
  return dt;
};

const diffDays = (a: Date, b: Date) => {
  const ta = toStart(a).getTime();
  const tb = toStart(b).getTime();
  const diff = ta - tb;
  return Math.floor(diff / (1000 * 60 * 60 * 24));
};

const formatDate = (dateStr: string) => {
  const date = fromISO(dateStr);
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
};

const isSameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

const CATEGORIES: Category[] = ["To Do", "In Progress", "Review", "Completed"];
const storageKey = "monthplanner_tasks_v1";

// -------- component --------
export default function MonthPlanner(): JSX.Element {
  const today = toStart(new Date());
  const [currentMonth, setCurrentMonth] = useState<Date>(
    new Date(today.getFullYear(), today.getMonth(), 1)
  );
  const [tasks, setTasks] = useState<Task[]>([]);

  // Modal for create/edit
  const [modalTask, setModalTask] = useState<Task | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);

  // Tooltip state
  const [tooltip, setTooltip] = useState<{
    content: string;
    x: number;
    y: number;
  } | null>(null);

  // Filters
  const [search, setSearch] = useState("");
  const [categoryFilters, setCategoryFilters] = useState<Category[]>([]);
  const [timeFilterWeeks, setTimeFilterWeeks] = useState<number | null>(null);

  // Drag‑select state
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef<string | null>(null);
  const [dragRange, setDragRange] = useState<{
    start: string;
    end: string;
  } | null>(null);

  // Resizing
  const resizingRef = useRef<{ taskId: string; side: "left" | "right" } | null>(
    null
  );

  // Load from storage
  useEffect(() => {
    const raw = localStorage.getItem(storageKey);
    if (raw) {
      try {
        const arr = JSON.parse(raw) as Task[];
        const validTasks = arr.filter((task) => {
          try {
            fromISO(task.start);
            fromISO(task.end);
            return true;
          } catch {
            return false;
          }
        });
        setTasks(validTasks);
      } catch (e) {
        console.error("Error parsing stored tasks", e);
      }
    }
  }, []);

  // Save to storage whenever tasks change
  useEffect(() => {
    localStorage.setItem(storageKey, JSON.stringify(tasks));
  }, [tasks]);

  // Build calendar weeks for currentMonth
  const weeks = useMemo(() => {
    const startOfMonth = new Date(
      currentMonth.getFullYear(),
      currentMonth.getMonth(),
      1
    );
    const endOfMonth = new Date(
      currentMonth.getFullYear(),
      currentMonth.getMonth() + 1,
      0
    );
    const startDay = startOfMonth.getDay(); // Sunday = 0
    const totalDays = endOfMonth.getDate();
    const result: Date[][] = [];
    let d = 1 - startDay;
    while (d <= totalDays) {
      const wk: Date[] = [];
      for (let i = 0; i < 7; i++) {
        wk.push(
          new Date(currentMonth.getFullYear(), currentMonth.getMonth(), d)
        );
        d++;
      }
      result.push(wk);
    }
    return result;
  }, [currentMonth]);

  const flatDays = useMemo(() => weeks.flat().map((d) => toStart(d)), [weeks]);

  // Filter tasks
  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (search && !t.title.toLowerCase().includes(search.toLowerCase()))
        return false;
      if (categoryFilters.length && !categoryFilters.includes(t.category))
        return false;
      if (timeFilterWeeks !== null) {
        const windowEnd = addDays(today, timeFilterWeeks * 7 - 1);
        const ts = fromISO(t.start);
        const te = fromISO(t.end);
        if (te < today || ts > windowEnd) return false;
      }
      return true;
    });
  }, [tasks, search, categoryFilters, timeFilterWeeks, today]);

  function splitTaskIntoSegments(task: Task) {
    const ts = fromISO(task.start);
    const te = fromISO(task.end);
    const gridStart = flatDays[0];
    const gridEnd = flatDays[flatDays.length - 1];
    if (te < gridStart || ts > gridEnd) {
      return [];
    }
    const startClamped = ts < gridStart ? gridStart : ts;
    const endClamped = te > gridEnd ? gridEnd : te;
    const segments: { weekIndex: number; startIndex: number; span: number }[] =
      [];
    let cursor = toStart(startClamped);
    while (cursor <= endClamped) {
      const idx = flatDays.findIndex((d) => isSameDay(d, cursor));
      if (idx === -1) {
        cursor = addDays(cursor, 1);
        continue;
      }
      const weekIndex = Math.floor(idx / 7);
      const weekLastIdx = weekIndex * 7 + 6;
      const daysLeftInWeek = weekLastIdx - idx + 1;
      const remainingDays = diffDays(endClamped, cursor) + 1;
      const span = Math.min(daysLeftInWeek, remainingDays);
      if (span > 0) {
        segments.push({ weekIndex, startIndex: idx, span });
      }
      cursor = addDays(cursor, span);
    }
    return segments;
  }

  // New helper: spanDays
  // function spanDays(task: Task): number {
  //   const ts = fromISO(task.start);
  //   const te = fromISO(task.end);
  //   return diffDays(te, ts) + 1;
  // }

  // Create/Edit modal helpers (unchanged)
  function openCreateModal(rangeStartIso: string, rangeEndIso: string) {
    setModalTask({
      id: Date.now().toString(),
      title: "",
      start: rangeStartIso,
      end: rangeEndIso,
      category: "To Do",
    });
    setIsModalOpen(true);
  }

  function openEditModal(task: Task) {
    setModalTask({ ...task });
    setIsModalOpen(true);
  }

  function saveModalTask() {
    if (!modalTask) return;
    const startDate = fromISO(modalTask.start);
    const endDate = fromISO(modalTask.end);
    if (startDate > endDate) {
      setModalTask({
        ...modalTask,
        start: modalTask.end,
        end: modalTask.start,
      });
      return;
    }
    const cleaned: Task = {
      ...modalTask,
      start: modalTask.start,
      end: modalTask.end,
    };
    setTasks((prev) => {
      const idx = prev.findIndex((p) => p.id === cleaned.id);
      if (idx >= 0) {
        const newArr = [...prev];
        newArr[idx] = cleaned;
        return newArr;
      } else {
        return [...prev, cleaned];
      }
    });
    setModalTask(null);
    setIsModalOpen(false);
    setDragRange(null);
  }

  function deleteModalTask(id: string) {
    setTasks((prev) => prev.filter((t) => t.id !== id));
    setModalTask(null);
    setIsModalOpen(false);
  }

  // Drag & drop & resizing logic (keep your existing implementations)
  function handleCellMouseDown(dateIso: string) {
    setDragging(true);
    dragStartRef.current = dateIso;
    setDragRange({ start: dateIso, end: dateIso });
  }

  function handleCellMouseEnter(dateIso: string) {
    if (!dragging || !dragStartRef.current) return;
    const a = dragStartRef.current;
    const start = a <= dateIso ? a : dateIso;
    const end = a <= dateIso ? dateIso : a;
    setDragRange({ start, end });
  }

  function handleMouseUpOnGrid() {
    if (!dragging) return;
    setDragging(false);
    if (dragRange) {
      openCreateModal(dragRange.start, dragRange.end);
    }
    dragStartRef.current = null;
  }

  function handleTaskDragStart(
    e: React.DragEvent,
    task: Task,
    segmentStartIso: string
  ) {
    const offsetDays = diffDays(fromISO(segmentStartIso), fromISO(task.start));
    e.dataTransfer.setData(
      "application/json",
      JSON.stringify({ taskId: task.id, offsetDays })
    );
    e.dataTransfer.effectAllowed = "move";
  }

  function handleGridDrop(e: React.DragEvent, targetIso: string) {
    e.preventDefault();
    try {
      const payload = JSON.parse(e.dataTransfer.getData("application/json"));
      const { taskId, offsetDays } = payload as {
        taskId: string;
        offsetDays: number;
      };
      setTasks((prev) =>
        prev.map((t) => {
          if (t.id !== taskId) return t;
          const origStart = fromISO(t.start);
          const origEnd = fromISO(t.end);
          const durationDays = diffDays(origEnd, origStart);
          const targetDate = fromISO(targetIso);
          const newStartDate = addDays(targetDate, -offsetDays);
          const newEndDate = addDays(newStartDate, durationDays);
          const newStart = toISODate(toStart(newStartDate));
          const newEnd = toISODate(toStart(newEndDate));
          return { ...t, start: newStart, end: newEnd };
        })
      );
    } catch (err) {
      console.error("Error on drop:", err);
    }
  }

  function startResizing(taskId: string, side: "left" | "right") {
    resizingRef.current = { taskId, side };
  }

  function handleCellEnterWhileResizing(cellIso: string) {
    const r = resizingRef.current;
    if (!r) return;
    setTasks((prev) =>
      prev.map((t) => {
        if (t.id !== r.taskId) return t;
        const cellDate = fromISO(cellIso);
        const startDate = fromISO(t.start);
        const endDate = fromISO(t.end);
        if (r.side === "left") {
          if (cellDate <= endDate) {
            const newStart = toISODate(toStart(cellDate));
            return { ...t, start: newStart };
          }
        } else {
          if (cellDate >= startDate) {
            const newEnd = toISODate(toStart(cellDate));
            return { ...t, end: newEnd };
          }
        }
        return t;
      })
    );
  }

  useEffect(() => {
    function onUp() {
      setDragging(false);
      dragStartRef.current = null;
      resizingRef.current = null;
    }
    window.addEventListener("mouseup", onUp);
    return () => window.removeEventListener("mouseup", onUp);
  }, []);

  const handleTaskMouseEnter = (
    e: React.MouseEvent<HTMLElement>,
    task: Task
  ) => {
    const taskInfo = `${task.title} (${task.category})\n${formatDate(
      task.start
    )} - ${formatDate(task.end)}`;
    setTooltip({
      content: taskInfo,
      x: e.clientX,
      y: e.clientY,
    });
    e.currentTarget.style.transform = "translateY(-1px)";
    e.currentTarget.style.boxShadow = "0 2px 5px rgba(0,0,0,0.3)";
  };
  const handleTaskMouseLeave = (e: React.MouseEvent<HTMLElement>) => {
    setTooltip(null);
    e.currentTarget.style.transform = "translateY(0)";
    e.currentTarget.style.boxShadow = "0 1px 3px rgba(0,0,0,0.2)";
  };

  function isSameMonthDay(d: Date) {
    return d.getMonth() === currentMonth.getMonth();
  }
  function cellClassForDate(d: Date) {
    const cls: string[] = ["day-cell"];
    if (!isSameMonthDay(d)) cls.push("outside-month");
    if (isSameDay(d, today)) cls.push("today");
    return cls.join(" ");
  }

  function prevMonth() {
    setCurrentMonth(
      new Date(currentMonth.getFullYear(), currentMonth.getMonth() - 1, 1)
    );
  }
  function nextMonth() {
    setCurrentMonth(
      new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 1)
    );
  }

  // ---- Render ----
  return (
    <div className="container py-4">
      {tooltip && (
        <div
          className="tooltip"
          style={{
            position: "fixed",
            top: tooltip.y + 10,
            left: tooltip.x + 10,
            backgroundColor: "rgba(0, 0, 0, 0.8)",
            color: "white",
            padding: "8px 11px",
            borderRadius: "4px",
            fontSize: "11px",
            zIndex: 1000,
            pointerEvents: "none",
            whiteSpace: "pre-line",
            boxShadow: "0 2px 5px rgba(0,0,0,0.2)",
            maxWidth: "200px",
          }}
        >
          {tooltip.content}
        </div>
      )}

      <div className="planner">
        <div className="controls">
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <button
              onClick={prevMonth}
              className="btn btn-sm btn-outline-primary"
            >
              ◀
            </button>
            <h4 style={{ margin: 0 }}>
              {currentMonth.toLocaleString(undefined, { month: "long" })}{" "}
              {currentMonth.getFullYear()}
            </h4>
            <button
              onClick={nextMonth}
              className="btn btn-sm btn-outline-primary"
            >
              ▶
            </button>
          </div>
          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <input
              // className=" form-control form-control-sm"
              placeholder="Search tasks..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <div style={{ display: "flex", gap: 11, alignItems: "center" }}>
              {CATEGORIES.map((c) => (
                <label key={c} style={{ fontSize: 13 }}>
                  <input
                    type="checkbox"
                    checked={categoryFilters.includes(c)}
                    onChange={() =>
                      setCategoryFilters((prev) =>
                        prev.includes(c)
                          ? prev.filter((x) => x !== c)
                          : [...prev, c]
                      )
                    }
                  />{" "}
                  {c}
                </label>
              ))}
            </div>
            <select
              // className=" form-select form-select-sm"
              value={timeFilterWeeks ?? ""}
              onChange={(e) =>
                setTimeFilterWeeks(
                  e.target.value ? Number(e.target.value) : null
                )
              }
            >
              <option value="">All time</option>
              <option value={1}>Within 1 week</option>
              <option value={2}>Within 2 weeks</option>
              <option value={3}>Within 3 weeks</option>
            </select>
          </div>
        </div>
        <p></p>

        <div
          className="weekdays"
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(7,1fr)",
            paddingBottom: "3px",
            paddingTop: "3px",
            border: "2px solid #eeeeee",
          }}
        >
          {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
            <div key={d} style={{ textAlign: "center", fontWeight: 700 }}>
              {d}
            </div>
          ))}
        </div>

        <div
          className="calendar-grid"
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(7,1fr)",
            gap: 2,
            border: "1px solid #ddd",
          }}
          onMouseUp={handleMouseUpOnGrid}
          onDragOver={(e) => e.preventDefault()}
        >
          {flatDays.map((date, idx) => {
            const iso = toISODate(date);
            const isInDrag =
              dragRange && iso >= dragRange.start && iso <= dragRange.end;
            const daySegments: {
              task: Task;
              seg: { weekIndex: number; startIndex: number; span: number };
            }[] = [];
            filteredTasks.forEach((t) => {
              const segs = splitTaskIntoSegments(t);
              segs.forEach((s) => {
                if (s.startIndex === idx) {
                  daySegments.push({ task: t, seg: s });
                }
              });
            });

            // find segments that span this cell
            const spanningSegments = filteredTasks.flatMap((t) => {
              const segs = splitTaskIntoSegments(t);
              return segs
                .filter(
                  (s) => idx >= s.startIndex && idx < s.startIndex + s.span
                )
                .map((s) => ({ task: t, seg: s }));
            });

            return (
              <div
                key={iso}
                className={`${cellClassForDate(date)} ${
                  isInDrag ? "drag-highlight" : ""
                }`}
                onMouseDown={() => handleCellMouseDown(iso)}
                onMouseEnter={() => {
                  handleCellEnterWhileResizing(iso);
                  handleCellMouseEnter(iso);
                }}
                onDoubleClick={() => openCreateModal(iso, iso)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => handleGridDrop(e, iso)}
                style={{
                  position: "relative",
                  padding: 6,
                  minHeight: 150,
                  border: "1px solid #eee",
                  background: !isSameMonthDay(date) ? "#f8f9fa" : "#fff",
                  color: !isSameMonthDay(date) ? "#999" : "#inherit",
                }}
              >
                <div
                  className="day-number"
                  style={{ fontWeight: 600, fontSize: 13 }}
                >
                  {date.getDate()}
                </div>

                {/* Connector lines for middle of multi-day tasks */}
                {spanningSegments.map(({ task, seg }, i) => {
                  const startIdx = seg.startIndex;
                  const endIdx = seg.startIndex + seg.span - 1;

                  const color =
                    task.category === "To Do"
                      ? "#0d6efd"
                      : task.category === "In Progress"
                      ? "#198754"
                      : task.category === "Review"
                      ? "#fd7e14"
                      : "#6c757d";

                  if (idx >= startIdx && idx <= endIdx) {
                    const yPos = 26 + i * 32;

                    const isStartCell = idx === startIdx;
                    const isEndCell = idx === endIdx;

                    return (
                      <div key={task.id + "-connector-" + i + "-" + idx}>
                        {/* LEFT RESIZE HANDLE — only in start cell */}
                        {isStartCell && (
                          <div
                            className="task-handle task-left"
                            style={{
                              width: 10,
                              height: "100%",
                              cursor: "ew-resize",
                              position: "absolute",
                              left: 0,
                              top: 0,
                              zIndex: 25,
                            }}
                            onMouseDown={(ev) => {
                              ev.stopPropagation();
                              startResizing(task.id, "left");
                            }}
                          />
                        )}

                        {/* Connector Bar */}
                        <div
                          style={{
                            position: "absolute",
                            top: yPos,
                            left: -3,
                            right: -3,
                            height: 15,
                            backgroundColor: color,
                            zIndex: 15,
                            borderRadius: 0,
                          }}
                        />

                        {/* Task Title + Edit Icon in start cell */}
                        {isStartCell && (
                          <div
                            style={{
                              position: "absolute",
                              top: yPos,
                              left: 4,
                              right: 4,
                              padding: "2px 4px",
                              backgroundColor: color,
                              color: "#fff",
                              borderRadius: 4,
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              zIndex: 20,
                              fontSize: 11,
                              cursor: "default",
                              userSelect: "none",
                            }}
                          >
                            <span
                              style={{
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                                whiteSpace: "nowrap",
                                flex: 1,
                              }}
                            >
                              {formatDate(task.start)} - {formatDate(task.end)}
                            </span>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                openEditModal(task);
                              }}
                              style={{
                                background: "none",
                                border: "none",
                                color: "#fff",
                                cursor: "pointer",
                                padding: 0,
                                marginLeft: 2,
                                fontSize: 11,
                                lineHeight: 1,
                              }}
                              title="Edit Task"
                            >
                              ✎
                            </button>
                          </div>
                        )}

                        {/* RIGHT RESIZE HANDLE — only in end cell */}
                        {isEndCell && (
                          <div
                            className="task-handle task-right"
                            style={{
                              width: 10,
                              height: "100%",
                              cursor: "ew-resize",
                              position: "absolute",
                              right: 0,
                              top: 0,
                              zIndex: 25,
                            }}
                            onMouseDown={(ev) => {
                              ev.stopPropagation();
                              startResizing(task.id, "right");
                            }}
                          />
                        )}
                      </div>
                    );
                  }

                  return null;
                })}

                {/* Existing task segments (boxes) */}
                {daySegments.map(({ task, seg }, i) => {
                  // const color =
                  //   task.category === "To Do"
                  //     ? "#0d6efd"
                  //     : task.category === "In Progress"
                  //     ? "#198754"
                  //     : task.category === "Review"
                  //     ? "#fd7e14"
                  //     : "#6c757d";
                  return (
                    <div
                      key={task.id + "-" + i}
                      draggable
                      onDragStart={(e) =>
                        handleTaskDragStart(
                          e,
                          task,
                          toISODate(flatDays[seg.startIndex])
                        )
                      }
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        openEditModal(task);
                      }}
                      className="task-segment"
                      onMouseEnter={(e) => handleTaskMouseEnter(e, task)}
                      onMouseLeave={handleTaskMouseLeave}
                      // style={{
                      //   position: "absolute",
                      //   top: 26 + i * 32,
                      //   left: 4,
                      //   right: 4,
                      //   height: 30,
                      //   background: color,
                      //   color: "#fff",
                      //   zIndex: 20,
                      //   padding: "0 6px",
                      //   borderRadius: 6,
                      //   display: "flex",
                      //   alignItems: "center",
                      //   justifyContent: "space-between",
                      //   overflow: "hidden",
                      //   whiteSpace: "nowrap",
                      //   textOverflow: "ellipsis",
                      //   cursor: "pointer",
                      //   boxShadow: "0 1px 3px rgba(0,0,0,0.2)",
                      //   transition: "transform 0.1s, boxShadow 0.1s",
                      // }}
                    >
                      {/* <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                          flex: 1,
                          overflow: "hidden",
                        }}
                      >
                        <div
                          className="task-handle task-left"
                          style={{
                            width: 10,
                            height: "100%",
                            cursor: "ew-resize",
                            position: "absolute",
                            left: 0,
                            top: 0,
                          }}
                          onMouseDown={(ev) => {
                            ev.stopPropagation();
                            startResizing(task.id, "left");
                          }}
                        />
                        <div
                          style={{
                            fontSize: 10,
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            paddingLeft: 10,
                          }}
                        >
                          {task.title}
                        </div>
                      </div> */}
                      {/* <div
                        style={{
                          display: "flex",
                          gap: 2,
                          alignItems: "center",
                        }}
                      >
                        <div style={{ fontSize: 10 }}>
                          {formatDate(task.start)} - {formatDate(task.end)}
                        </div>
                        <div style={{ fontSize: 10 }}>{task.category}</div>
                        <button
                          style={{
                            background: "none",
                            border: "none",
                            color: "#fff",
                            cursor: "pointer",
                            padding: 0,
                            fontSize: 11,
                            borderRadius: "50%",
                            width: 20,
                            height: 20,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                          onClick={(e) => {
                            e.stopPropagation();
                            openEditModal(task);
                          }}
                          title="Edit task"
                        >
                          ✎
                        </button>
                        <div
                          className="task-handle task-right"
                          style={{
                            width: 10,
                            height: "100%",
                            cursor: "ew-resize",
                            position: "absolute",
                            right: 0,
                            top: 0,
                          }}
                          onMouseDown={(ev) => {
                            ev.stopPropagation();
                            startResizing(task.id, "right");
                          }}
                        />
                      </div> */}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>

        {/* Legend */}
        {/* <div
          style={{
            marginTop: 11,
            display: "flex",
            gap: 8,
            alignItems: "center",
          }}
        >
          {CATEGORIES.map((c) => (
            <div
              key={c}
              style={{ display: "flex", gap: 6, alignItems: "center" }}
            >
              <div
                style={{
                  width: 14,
                  height: 14,
                  borderRadius: 4,
                  background:
                    c === "To Do"
                      ? "#0d6efd"
                      : c === "In Progress"
                      ? "#198754"
                      : c === "Review"
                      ? "#fd7e14"
                      : "#6c757d",
                }}
              />
              <div style={{ fontSize: 13 }}>{c}</div>
            </div>
          ))}
        </div> */}

        {/* Modal */}
        {isModalOpen && modalTask && (
          <div
            style={{
              position: "fixed",
              inset: 0,
              background: "rgba(0,0,0,0.35)",
              zIndex: 200,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
            onMouseDown={() => {
              setIsModalOpen(false);
              setModalTask(null);
            }}
          >
            <div
              style={{
                width: 520,
                background: "#fff",
                borderRadius: 8,
                padding: 16,
              }}
              onMouseDown={(e) => e.stopPropagation()}
            >
              <h4 style={{ marginTop: 0 }}>
                {tasks.find((t) => t.id === modalTask.id)
                  ? "Edit Task"
                  : "New Task"}
              </h4>
              <div style={{ display: "grid", gap: 8 }}>
                <input
                  value={modalTask.title}
                  onChange={(e) =>
                    setModalTask({ ...modalTask, title: e.target.value })
                  }
                  placeholder="Task title"
                />
                <div style={{ display: "flex", gap: 8 }}>
                  <div style={{ flex: 1 }}>
                    <label style={{ fontSize: 16 }}>Start Date</label>
                    <input
                      className=" form-control form-control-sm"
                      type="date"
                      value={modalTask.start}
                      onChange={(e) =>
                        setModalTask({ ...modalTask, start: e.target.value })
                      }
                    />
                  </div>
                  <div style={{ flex: 1 }}>
                    <label style={{ fontSize: 16 }}>End Date</label>
                    <input
                      className=" form-control form-control-sm"
                      type="date"
                      value={modalTask.end}
                      onChange={(e) =>
                        setModalTask({ ...modalTask, end: e.target.value })
                      }
                    />
                  </div>
                </div>

                <label style={{ fontSize: 16 }}>Category</label>
                <select
                  className=" form-select form-select-sm"
                  value={modalTask.category}
                  onChange={(e) =>
                    setModalTask({
                      ...modalTask,
                      category: e.target.value as Category,
                    })
                  }
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>

                <hr></hr>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <button onClick={saveModalTask} className="btn btn-primary">
                    Save
                  </button>
                  <button
                    onClick={() => {
                      setIsModalOpen(false);
                      setModalTask(null);
                    }}
                    className="btn btn-secondary"
                  >
                    Cancel
                  </button>
                  {tasks.find((t) => t.id === modalTask.id) && (
                    <button
                      className="btn btn-danger"
                      onClick={() => deleteModalTask(modalTask.id)}
                    >
                      Delete
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
