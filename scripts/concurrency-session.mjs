import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { setTimeout as delay } from "node:timers/promises";
import { localTestDb } from "./local-test-db.mjs";

const { env, psqlArgs, psql, isolated } = localTestDb();
const versions = psql("select version from supabase_migrations.schema_migrations order by version;");
assert.ok(
  versions.status === 0 &&
    versions.stdout.trim() === [2, 4, 5, 6, 7, 8, 9].map((n) => `202611270${n}0000`)
      .concat("20261217010000", "20261217020000", "20261217030000", "20261217040000",
        "20261219010000", "20261219020000", "20261219030000", "20261220010000", "20261221010000", "20261221020000").join("\n"),
  "시험 DB 마이그레이션 확인 필요",
);

const templates = ["fixtures", "assertions", "cleanup"].map((name) =>
  readFileSync(new URL(`../supabase/verify/concurrency/${name}.sql`, import.meta.url), "utf8"),
);
const run = `s56-${randomUUID()}`;
const conflicts = new Set(["r5_time", "r5_key", "r6_time", "r6_key", "r6_stale"]);
const active = new Set();
let interrupted = false;
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => {
    interrupted = true;
    process.exitCode = 1;
    for (const client of active) client.end();
  });
}

// One outstanding command per pipe. Only a complete SELECT marker releases the next step.
// Never forward raw stderr, SQL, claims or confirmation results to the test reporter.
function session() {
  const child = spawn("docker", psqlArgs(true), { env });
  const marker = randomUUID();
  let pending;
  let errorText = "";
  let failure;
  const closed = new Promise((resolve) => {
    child.on("error", () => {
      failure = new Error("docker exec 오류");
    });
    child.stdin.on("error", () => {
      child.kill();
    });
    child.stderr.setEncoding("utf8").on("data", (chunk) => {
      if (errorText.length < 4096) errorText += chunk.slice(0, 4096);
    });
    child.on("close", (code) => {
      const match = errorText.match(/ERROR:\s+([A-Z0-9]{5}): ([^\r\n]+)/);
      if (code === 3 && match?.[1] === "PT409" && conflicts.has(match[2])) {
        failure = Object.assign(new Error("PT409"), { conflict: match[2] });
      } else if (code !== 0 || pending) {
        failure ??= new Error(`psql 종료 ${code}, SQLSTATE ${match?.[1] ?? "unknown"}`);
      }
      if (pending) pending.reject(failure);
      resolve();
    });
  });
  createInterface({ input: child.stdout }).on("line", (line) => {
    if (!pending) return;
    if (line === marker) pending.resolve(pending.lines.join("\n"));
    else if (pending.lines.length < 32 && line.length < 8192) pending.lines.push(line);
    else pending.reject(new Error("psql 결과 크기 초과"));
  });

  function query(sql, timeout = 28000) {
    if (pending || child.stdin.destroyed || child.stdin.writableEnded || failure)
      throw failure ?? new Error("세션 상태 오류");
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.reject(new Error("psql 응답 시간 초과"));
        child.stdin.end();
      }, timeout);
      function finish(fn, value) {
        clearTimeout(timer);
        pending = undefined;
        fn(value);
      }
      pending = {
        lines: [],
        resolve: (value) => finish(resolve, value),
        reject: (error) => finish(reject, error),
      };
      child.stdin.write(`${sql};\nselect '${marker}';\n`);
    });
  }

  const client = {
    query,
    async open() {
      const pid = await query(
        `set application_name='${run}';
        set lock_timeout='15s'; set statement_timeout='25s';
        set idle_in_transaction_session_timeout='40s';
        select pg_backend_pid()`,
        10000,
      );
      assert.ok(/^\d+$/.test(pid), "PID 확인 실패");
      client.pid = Number(pid);
    },
    async begin(role = "service_role") {
      const owner = role === "a" || role === "b";
      await query(`begin isolation level read committed; set local role ${owner ? "authenticated" : role}`);
    },
    start(sql) {
      // Attach a rejection handler immediately, including while the observer is polling.
      client.result = query(sql).then(
        (value) => ({ value }),
        (error) => ({ error }),
      );
      return client.result;
    },
    async finish() {
      const { value, error } = await client.result;
      if (error?.conflict) return error.conflict; // ON_ERROR_STOP exited and rolled back.
      if (error) throw error;
      await query("commit");
      return value;
    },
    end() {
      child.stdin.end(); // EOF rolls back an outstanding transaction.
    },
    async close() {
      active.delete(client);
      if (!child.stdin.writableEnded) client.end();
      const timer = setTimeout(() => child.kill("SIGKILL"), 3000);
      try {
        await closed;
      } finally {
        clearTimeout(timer);
      }
      if (failure && !failure.conflict) throw failure;
    },
  };
  active.add(client);
  return client;
}

export async function until(probe, message, ms = 5000) {
  const deadline = performance.now() + ms;
  do {
    if (await probe()) return;
    await delay(50);
  } while (performance.now() < deadline);
  throw new Error(message);
}

const emptyLookup = `select not exists(select from lookup_private.send_budgets)
  and not exists(select from lookup_private.rate_limits) and not exists(select from lookup_private.tickets)
  and not exists(select from lookup_private.sessions) and not exists(select from lookup_private.session_bookings)
  and not exists(select from lookup_private.send_attempts) and not exists(select from lookup_private.requests)
  and not exists(select from lookup_private.flows) and not (select sending_enabled from lookup_private.send_control)`;

export async function scenario(body, lookup = false) {
  if (lookup) assert.ok(isolated, "예약 찾기는 실행기 전용 DB가 필요합니다");
  let ownsLookup = false;
  assert.ok(!interrupted, "실행 중단");
  const ids = Object.fromEntries([..."abuvnmfgy"].map((k) => [k, randomUUID()]));
  const [fixtures, assertions, cleanup] = templates.map((sql) =>
    sql.replace(/@([a-z])\b/g, (_, name) => ids[name]),
  );
  const admin = session();
  const clients = [];
  const { query } = admin;
  const timeout = setTimeout(() => {
    for (const client of [admin, ...clients]) if (active.has(client)) client.end();
  }, 60000);
  let bodyFailed = false;
  let bodyError;
  try {
    await admin.open();
    if (lookup) {
      assert.equal(await query(emptyLookup), "t", "기존 인증 데이터 발견");
      ownsLookup = true;
      await query("update lookup_private.send_control set sending_enabled=true");
    }
    const day = await query(fixtures);
    assert.ok(/^\d{4}-\d\d-\d\d$/.test(day));
    const time = (hour) => `'${day} ${hour}:00+09'::timestamptz`;

    async function connect(roles) {
      const group = roles.map(() => session());
      clients.push(...group);
      await Promise.all(
        group.map(async (c, i) => {
          await c.open();
          if (roles[i] === "batch") return; // Start a fresh snapshot at the actual tick.
          await c.begin(roles[i]);
          if (["a", "b"].includes(roles[i])) {
            const sub = roles[i] === "a" ? ids.u : ids.v;
            await c.query(
              `set local "request.jwt.claims"='{"sub":"${sub}","role":"authenticated","is_anonymous":false}'`,
            );
          }
        }),
      );
      assert.equal(new Set([admin.pid, ...group.map((c) => c.pid)]).size, group.length + 1);
      return group;
    }

    async function blocked(leader, followers, advisory = false) {
      const pids = followers.map((c) => c.pid);
      await until(async () => {
        if (interrupted) throw new Error("실행 중단");
        const rows = await query(`select coalesce(json_object_agg(pid,pg_blocking_pids(pid)),'{}')
          from pg_stat_activity where pid in (${pids}) and application_name='${run}'
          and state='active' and wait_event_type='Lock' ${advisory ? "and wait_event='advisory'" : ""}`);
        const edges = JSON.parse(rows);
        // PostgreSQL can report the waiter ahead of us in the queue as a soft blocker.
        const reached = new Set([leader.pid]);
        for (let i = 0; i < pids.length; i++) {
          for (const pid of pids) if (edges[pid]?.some((p) => reached.has(p))) reached.add(pid);
        }
        return pids.every((pid) => reached.has(pid) && edges[pid].every((p) => reached.has(p)));
      }, `실제 잠금 대기 ${pids.length}건 확인 실패`);
    }

    async function race(calls, advisory = false) {
      const group = await connect(calls.map((c) => c.role));
      const first = await Promise.race(group.map((c, i) => c.start(calls[i].sql).then(() => c)));
      const { error } = await first.result;
      if (error) throw error;
      await blocked(
        first,
        group.filter((c) => c !== first),
        advisory,
      );
      return Promise.all(group.map((c) => c.finish()));
    }

    async function execute(call) {
      const [c] = await connect([call.role]);
      c.start(call.sql);
      const value = await c.finish();
      await c.close();
      return value;
    }

    async function ordered(first, next, { advisory = false } = {}) {
      const [a, b] = await connect([first.role, next.role]);
      const result = await a.query(first.sql);
      b.start(next.sql);
      await blocked(a, [b], advisory);
      await a.query("commit");
      return [result, await b.finish()];
    }

    function online(
      hour,
      {
        i = 0,
        shop = ids.a,
        service = ids.n,
        key = randomUUID(),
        token = randomBytes(32).toString("hex"),
        phone = `0100000000${i}`,
      } = {},
    ) {
      return {
        key,
        token,
        shop,
        sql: `select public.r5_create('s56-${shop}','${service}',${time(hour)},1,1,
        'Fixture ${i}','${phone}','r5-privacy-v1','${key}','${token}')->>'created'`,
      };
    }

    const match = (r) => `shop_id='${r.shop}' and idempotency_key='${r.key}'
      and confirmation_token_hash=decode('${r.token}','hex')`;
    async function expect(sql, message = "예약 원장 불일치") {
      assert.equal(await query(sql), "t", message);
    }
    async function check({
      bookings = 1,
      blocks = 0,
      slots = 3,
      events = bookings,
      notices = bookings,
    } = {}) {
      // Missing/extra, timestamps, exclusive ownership, duplicates, notification links.
      const expected = [0, 0, 0, 0, 0, 0, bookings, blocks, slots, events, notices, notices];
      assert.equal(await query(assertions), expected.join("|"), "DATA-01 / 원장 대조");
    }
    await body({
      run,
      ids,
      day,
      query,
      connect,
      blocked,
      race,
      online,
      check,
      assertions,
      time,
      execute,
      ordered,
      match,
      expect,
    });
  } catch (error) {
    bodyFailed = true;
    bodyError = error;
  }
  clearTimeout(timeout);

  // Cleanup always runs. Its own failures must not replace the original test failure.
  const cleanupErrors = [];
  // Use an independent connection even if the observer itself failed.
  const stops = await Promise.allSettled([...clients, admin].map((c) => c.close()));
  for (const stop of stops) if (stop.status === "rejected") cleanupErrors.push(stop.reason);
  const janitor = session();
  active.delete(janitor); // Interrupts should still allow the cleanup transaction to finish.
  try {
    await janitor.open();
    await until(
      async () =>
        (await janitor.query(`select count(*) from pg_stat_activity
        where application_name='${run}' and pid<>pg_backend_pid()`)) === "0",
      "시험 세션 잔존",
      30000,
    );
    if (ownsLookup) {
      await janitor.query("set teum.isolated_lookup='owned'");
      await janitor.query(readFileSync(new URL("../supabase/verify/concurrency/lookup_cleanup.sql", import.meta.url), "utf8"));
      assert.equal(await janitor.query(emptyLookup), "t", "인증·예산 잔존");
    }
    assert.equal(await janitor.query(cleanup), "0", "시험 데이터 잔존");
  } catch (error) {
    cleanupErrors.push(error);
  }
  try {
    await janitor.close();
  } catch (error) {
    cleanupErrors.push(error);
  }

  if (bodyFailed) {
    for (const error of cleanupErrors) console.error(`[정리 오류] ${error.message}`);
    throw bodyError;
  }
  if (cleanupErrors.length) throw cleanupErrors[0];
}
