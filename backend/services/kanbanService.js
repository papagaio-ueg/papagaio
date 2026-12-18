const { getDb } = require('../db/database');

const WEEK_ORDER = ['Semana 1', 'Semana 2', 'Semana 3', 'Semana 4 (Atual)'];
const MONTH_NAMES_PT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

function stripHtml(html) {
  return String(html || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatDueLabel(dueDateStr, rawStatus = null, progress = 0) {
  if (!dueDateStr) {
    if (rawStatus) return `${rawStatus} • ${Math.round(Number(progress || 0))}%`;
    return 'Sem prazo';
  }
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const due = new Date(`${dueDateStr}T00:00:00`);
  const diffDays = Math.round((due.getTime() - today.getTime()) / (24 * 60 * 60 * 1000));

  if (diffDays < 0) return `Atrasada (${Math.abs(diffDays)}d)`;
  if (diffDays === 0) return 'Vence Hoje';
  if (diffDays === 1) return 'Vence Amanhã';
  return `Vence em ${diffDays} dias`;
}

function formatMonthBucket(ym) {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m) return ym;
  return `${MONTH_NAMES_PT[(m - 1) % 12]}/${String(y).slice(2)}`;
}

function getKanbanSummary() {
  const db = getDb();
  const tasks = db.prepare('SELECT * FROM kanban_tasks ORDER BY id ASC').all();

  let todo = 0;
  let doing = 0;
  let done = 0;
  let onTime = 0;
  let late = 0;
  let totalValor = 0;
  let completedValor = 0;
  let totalCusto = 0;
  let progressSum = 0;

  const projectMap = new Map();
  const statusBreakdown = {};
  const responsibleMap = new Map();
  const weekStats = new Map(
    WEEK_ORDER.map((label) => [label, { completed: 0, newDemands: 0 }])
  );
  const monthStats = new Map();
  let hasExternalDates = false;

  for (const t of tasks) {
    const prog = Math.max(0, Math.min(100, Number(t.progress ?? (t.status === 'done' ? 100 : 0))));
    const valor = Number(t.valor) || 0;
    const custo = Number(t.custo) || 0;
    const projectLabel = String(t.project_name || t.tag || 'Geral').trim() || 'Geral';
    const rawStatusLabel = String(
      t.raw_status || (t.status === 'done' ? 'Concluída' : t.status === 'doing' ? 'Em Progresso' : 'Em Espera')
    ).trim();

    progressSum += prog;
    totalValor += valor;
    totalCusto += custo;
    statusBreakdown[rawStatusLabel] = (statusBreakdown[rawStatusLabel] || 0) + 1;

    if (t.status === 'todo') todo += 1;
    else if (t.status === 'doing') doing += 1;
    else if (t.status === 'done') {
      done += 1;
      completedValor += valor;
      if (t.completed_on_time === 0) late += 1;
      else onTime += 1;
    }

    if (!projectMap.has(projectLabel)) {
      projectMap.set(projectLabel, {
        tag: projectLabel,
        projectId: t.project_id ?? null,
        count: 0,
        doneCount: 0,
        doingCount: 0,
        todoCount: 0,
        progressSum: 0,
        totalValor: 0
      });
    }
    const proj = projectMap.get(projectLabel);
    proj.count += 1;
    proj.progressSum += prog;
    proj.totalValor += valor;
    if (t.status === 'done') proj.doneCount += 1;
    else if (t.status === 'doing') proj.doingCount += 1;
    else proj.todoCount += 1;

    if (t.assignee) {
      if (!responsibleMap.has(t.assignee)) {
        responsibleMap.set(t.assignee, { email: t.assignee, total: 0, done: 0, pending: 0, progressSum: 0 });
      }
      const resp = responsibleMap.get(t.assignee);
      resp.total += 1;
      resp.progressSum += prog;
      if (t.status === 'done') resp.done += 1;
      else resp.pending += 1;
    }

    if (t.created_at_external && /^\d{4}-\d{2}/.test(t.created_at_external)) {
      hasExternalDates = true;
      const ym = t.created_at_external.slice(0, 7);
      if (!monthStats.has(ym)) {
        monthStats.set(ym, { completed: 0, newDemands: 0 });
      }
      const mBucket = monthStats.get(ym);
      mBucket.newDemands += 1;
      if (t.status === 'done') mBucket.completed += 1;
    }

    const wk = weekStats.has(t.week_label) ? t.week_label : 'Semana 4 (Atual)';
    const bucket = weekStats.get(wk);
    bucket.newDemands += 1;
    if (t.status === 'done') {
      bucket.completed += 1;
    }
  }

  const totalDelivered = onTime + late;
  const onTimeRate = totalDelivered > 0 ? Math.round((onTime / totalDelivered) * 100) : 100;
  const avgProgress = tasks.length > 0 ? Math.round((progressSum / tasks.length) * 10) / 10 : 0;

  // Pending tasks prioritized by urgent priority, lowest progress, and creation date
  const pendingTasks = tasks
    .filter((t) => t.status !== 'done')
    .sort((a, b) => {
      const pOrder = { urgent: 0, high: 1, normal: 2, low: 3 };
      const pa = pOrder[a.priority] ?? 2;
      const pb = pOrder[b.priority] ?? 2;
      if (pa !== pb) return pa - pb;
      const progDiff = Number(a.progress || 0) - Number(b.progress || 0);
      if (progDiff !== 0) return progDiff;
      if (a.due_date || b.due_date) {
        return String(a.due_date || '9999').localeCompare(String(b.due_date || '9999'));
      }
      return String(b.created_at_external || '').localeCompare(String(a.created_at_external || ''));
    });

  const bottlenecks = pendingTasks.slice(0, 5).map((t) => ({
    id: t.id,
    externalId: t.external_id,
    title: t.title,
    tag: String(t.project_name || t.tag || 'Geral').trim(),
    assignee: t.assignee,
    dueDate: t.due_date,
    rawStatus: t.raw_status,
    progress: Number(t.progress || 0),
    dueLabel: formatDueLabel(t.due_date, t.raw_status, t.progress),
    urgent: t.priority === 'urgent'
  }));

  const disciplines = Array.from(projectMap.values())
    .map((p) => ({
      tag: p.tag,
      projectId: p.projectId,
      count: p.count,
      doneCount: p.doneCount,
      doingCount: p.doingCount,
      todoCount: p.todoCount,
      avgProgress: p.count > 0 ? Math.round((p.progressSum / p.count) * 10) / 10 : 0,
      totalValor: p.totalValor
    }))
    .sort((a, b) => b.count - a.count);

  let timeline;
  let timelineMode = 'weekly';
  if (hasExternalDates && monthStats.size >= 2) {
    timelineMode = 'monthly';
    const sortedMonths = Array.from(monthStats.keys()).sort().slice(-12);
    timeline = {
      mode: 'monthly',
      labels: sortedMonths.map(formatMonthBucket),
      completed: sortedMonths.map((ym) => monthStats.get(ym).completed),
      newDemands: sortedMonths.map((ym) => monthStats.get(ym).newDemands)
    };
  } else {
    timeline = {
      mode: 'weekly',
      labels: WEEK_ORDER,
      completed: WEEK_ORDER.map((w) => weekStats.get(w).completed),
      newDemands: WEEK_ORDER.map((w) => weekStats.get(w).newDemands)
    };
  }

  const responsibles = Array.from(responsibleMap.values())
    .map((r) => ({
      email: r.email,
      total: r.total,
      done: r.done,
      pending: r.pending,
      avgProgress: r.total > 0 ? Math.round((r.progressSum / r.total) * 10) / 10 : 0
    }))
    .sort((a, b) => b.total - a.total);

  const historyMeta = db.prepare(`
    SELECT COUNT(*) AS snapshotsCount, MAX(recorded_at) AS lastRecordedAt
    FROM gaio_tasks_history
  `).get();

  const sources = Array.from(new Set(tasks.map((t) => t.source)));
  const lastUpdatedAt = tasks.length
    ? tasks.reduce((max, t) => (t.updated_at > max ? t.updated_at : max), tasks[0].updated_at)
    : null;

  return {
    kpis: {
      pendingWeek: todo + doing,
      completedMonth: done,
      onTimeRate,
      totalTags: disciplines.length,
      avgProgress,
      totalValor,
      completedValor,
      totalCusto
    },
    funnel: {
      todo,
      doing,
      done,
      total: tasks.length
    },
    disciplines,
    statusBreakdown,
    responsibles,
    deliveryHealth: {
      onTime,
      late,
      rate: onTimeRate
    },
    bottlenecks,
    timeline,
    history: {
      snapshotsCount: Number(historyMeta?.snapshotsCount || 0),
      lastRecordedAt: historyMeta?.lastRecordedAt || null
    },
    meta: {
      sources,
      totalTasks: tasks.length,
      projectsCount: disciplines.length,
      timelineMode,
      lastUpdatedAt
    }
  };
}

function listTasks({ status = null, rawStatus = null, tag = null, assignee = null, search = null, limit = 100 } = {}) {
  const db = getDb();
  const clauses = [];
  const params = [];

  if (status && ['todo', 'doing', 'done'].includes(status)) {
    clauses.push('status = ?');
    params.push(status);
  }
  if (rawStatus) {
    clauses.push('raw_status = ?');
    params.push(rawStatus);
  }
  if (tag) {
    clauses.push('(tag = ? OR project_name = ?)');
    params.push(tag, tag);
  }
  if (assignee) {
    clauses.push('assignee = ?');
    params.push(assignee);
  }
  if (search && String(search).trim()) {
    const like = `%${String(search).trim().toLowerCase()}%`;
    clauses.push("(LOWER(title) LIKE ? OR LOWER(COALESCE(assignee, '')) LIKE ? OR LOWER(COALESCE(project_name, tag, '')) LIKE ?)");
    params.push(like, like, like);
  }

  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const safeLimit = Math.max(1, Math.min(1000, Number(limit) || 100));
  params.push(safeLimit);

  const rows = db.prepare(`
    SELECT id, external_id, title, status, raw_status, description, progress, priority_num, valor, custo, complexity, estimated_time, project_id, project_name, created_at_external, tag, assignee, due_date, completed_on_time, priority, week_label, source, updated_at
    FROM kanban_tasks
    ${where}
    ORDER BY COALESCE(created_at_external, updated_at) DESC, id DESC
    LIMIT ?
  `).all(...params);

  return rows.map((r) => ({
    id: r.id,
    externalId: r.external_id,
    title: r.title,
    status: r.status,
    rawStatus: r.raw_status || (r.status === 'done' ? 'Concluída' : r.status === 'doing' ? 'Em Progresso' : 'Em Espera'),
    descriptionText: stripHtml(r.description),
    progress: Number(r.progress ?? (r.status === 'done' ? 100 : 0)),
    priority: r.priority,
    priorityNum: r.priority_num ?? 3,
    valor: Number(r.valor || 0),
    custo: Number(r.custo || 0),
    complexity: r.complexity || null,
    estimatedTime: r.estimated_time || null,
    projectId: r.project_id ?? null,
    projectName: r.project_name || r.tag,
    tag: r.tag,
    assignee: r.assignee || null,
    createdAtExternal: r.created_at_external || null,
    dueDate: r.due_date || null,
    source: r.source,
    updatedAt: r.updated_at
  }));
}

function getTasksHistory(limit = 30) {
  const db = getDb();
  const safeLimit = Math.max(1, Math.min(200, Number(limit) || 30));
  const rows = db.prepare(`
    SELECT id, total_tasks, todo_count, doing_count, done_count, projects_count, total_valor, avg_progress, status_breakdown_json, source_url, snapshot_timestamp, recorded_at
    FROM gaio_tasks_history
    ORDER BY id DESC
    LIMIT ?
  `).all(safeLimit);

  return rows.map((r) => {
    let statusBreakdown = {};
    try {
      statusBreakdown = r.status_breakdown_json ? JSON.parse(r.status_breakdown_json) : {};
    } catch (_err) {
      statusBreakdown = {};
    }
    return {
      id: r.id,
      totalTasks: r.total_tasks,
      todoCount: r.todo_count,
      doingCount: r.doing_count,
      doneCount: r.done_count,
      projectsCount: r.projects_count,
      totalValor: r.total_valor,
      avgProgress: r.avg_progress,
      statusBreakdown,
      sourceUrl: r.source_url,
      snapshotTimestamp: r.snapshot_timestamp,
      recordedAt: r.recorded_at
    };
  });
}

module.exports = {
  getKanbanSummary,
  listTasks,
  getTasksHistory
};
