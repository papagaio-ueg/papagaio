const { getDb } = require('../db/database');

const WEEK_ORDER = ['Semana 1', 'Semana 2', 'Semana 3', 'Semana 4 (Atual)'];

function formatDueLabel(dueDateStr) {
  if (!dueDateStr) return 'Sem prazo';
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const due = new Date(`${dueDateStr}T00:00:00`);
  const diffDays = Math.round((due.getTime() - today.getTime()) / (24 * 60 * 60 * 1000));

  if (diffDays < 0) return `Atrasada (${Math.abs(diffDays)}d)`;
  if (diffDays === 0) return 'Vence Hoje';
  if (diffDays === 1) return 'Vence Amanhã';
  return `Vence em ${diffDays} dias`;
}

function getKanbanSummary() {
  const db = getDb();
  const tasks = db.prepare('SELECT * FROM kanban_tasks ORDER BY id ASC').all();

  let todo = 0;
  let doing = 0;
  let done = 0;
  let onTime = 0;
  let late = 0;

  const tagCounts = new Map();
  const weekStats = new Map(
    WEEK_ORDER.map((label) => [label, { completed: 0, newDemands: 0 }])
  );

  for (const t of tasks) {
    if (t.status === 'todo') todo += 1;
    else if (t.status === 'doing') doing += 1;
    else if (t.status === 'done') {
      done += 1;
      if (t.completed_on_time === 0) late += 1;
      else onTime += 1;
    }

    tagCounts.set(t.tag, (tagCounts.get(t.tag) || 0) + 1);

    const wk = weekStats.has(t.week_label) ? t.week_label : 'Semana 4 (Atual)';
    const bucket = weekStats.get(wk);
    bucket.newDemands += 1;
    if (t.status === 'done') {
      bucket.completed += 1;
    }
  }

  const totalDelivered = onTime + late;
  const onTimeRate = totalDelivered > 0 ? Math.round((onTime / totalDelivered) * 100) : 100;

  // Pending tasks due soon / active
  const pendingTasks = tasks
    .filter((t) => t.status !== 'done')
    .sort((a, b) => {
      const pOrder = { urgent: 0, high: 1, normal: 2, low: 3 };
      const pa = pOrder[a.priority] ?? 2;
      const pb = pOrder[b.priority] ?? 2;
      if (pa !== pb) return pa - pb;
      return String(a.due_date || '9999').localeCompare(String(b.due_date || '9999'));
    });

  const bottlenecks = pendingTasks.slice(0, 4).map((t) => ({
    id: t.id,
    externalId: t.external_id,
    title: t.title,
    tag: t.tag,
    assignee: t.assignee,
    dueDate: t.due_date,
    dueLabel: formatDueLabel(t.due_date),
    urgent: t.priority === 'urgent'
  }));

  const disciplines = Array.from(tagCounts.entries())
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count);

  const timeline = {
    labels: WEEK_ORDER,
    completed: WEEK_ORDER.map((w) => weekStats.get(w).completed),
    newDemands: WEEK_ORDER.map((w) => weekStats.get(w).newDemands)
  };

  const sources = Array.from(new Set(tasks.map((t) => t.source)));
  const lastUpdatedAt = tasks.length
    ? tasks.reduce((max, t) => (t.updated_at > max ? t.updated_at : max), tasks[0].updated_at)
    : null;

  return {
    kpis: {
      pendingWeek: todo + doing,
      completedMonth: done,
      onTimeRate,
      totalTags: disciplines.length
    },
    funnel: {
      todo,
      doing,
      done,
      total: tasks.length
    },
    disciplines,
    deliveryHealth: {
      onTime,
      late,
      rate: onTimeRate
    },
    bottlenecks,
    timeline,
    meta: {
      sources,
      totalTasks: tasks.length,
      lastUpdatedAt
    }
  };
}

function listTasks({ status = null, tag = null, limit = 50 } = {}) {
  const db = getDb();
  const clauses = [];
  const params = [];

  if (status && ['todo', 'doing', 'done'].includes(status)) {
    clauses.push('status = ?');
    params.push(status);
  }
  if (tag) {
    clauses.push('tag = ?');
    params.push(tag);
  }

  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const safeLimit = Math.max(1, Math.min(200, Number(limit) || 50));
  params.push(safeLimit);

  return db.prepare(`
    SELECT id, external_id, title, status, tag, assignee, due_date, completed_on_time, priority, week_label, source, updated_at
    FROM kanban_tasks
    ${where}
    ORDER BY id DESC
    LIMIT ?
  `).all(...params);
}

module.exports = {
  getKanbanSummary,
  listTasks
};
