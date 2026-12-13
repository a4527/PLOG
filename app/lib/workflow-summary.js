export async function readWorkflowSummary(db) {
  const { rows:[record] } = await db.query(`
    SELECT (
      SELECT to_jsonb(d) FROM v_daily_workflow d
      WHERE run_date = (now() AT TIME ZONE 'Asia/Seoul')::date
    ) AS summary,
    (SELECT to_jsonb(b) FROM v_workflow_backlog b) AS backlog,
    (SELECT coalesce(jsonb_agg(to_jsonb(f) ORDER BY f.reason), '[]'::jsonb) FROM v_workflow_failures f) AS failures`);
  return record;
}
