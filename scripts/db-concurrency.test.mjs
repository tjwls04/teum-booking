import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { scenario, until } from "./concurrency-session.mjs";

test("RACE-01 · 같은 시간에 서로 다른 온라인 요청 10건", async () => {
  await scenario(async (db) => {
    const calls = Array.from({ length: 10 }, (_, i) => db.online("10:00", { i }));
    const results = await db.race(calls);
    assert.deepEqual(results.toSorted(), [...Array(9).fill("r5_time"), "true"]);
    const winner = calls[results.indexOf("true")];
    await db.expect(`select status='confirmed' and deposit_status='not_required'
      and starts_at=${db.time("10:00")} and duration_minutes=30 and buffer_minutes=15
      from public.bookings where ${db.match(winner)}`);
    await db.check();
  });
});

test("RACE-05 · 같은 키·토큰·본문 10건", async () => {
  await scenario(async (db) => {
    const request = db.online("10:00");
    const results = await db.race(Array(10).fill(request), true);
    assert.deepEqual(results.sort(), [...Array(9).fill("false"), "true"]);
    await db.check();
    await db.expect(`select count(*)=1 from public.bookings where ${db.match(request)}`);
  });
});

for (const rollback of [false, true]) {
  test(`RACE-05 · 선점 요청 ${rollback ? "ROLLBACK" : "COMMIT"} 뒤 대기자 복구`, async () => {
    await scenario(async (db) => {
      const request = db.online("10:00");
      const [a, b] = await db.connect(["service_role", "service_role"]);
      assert.equal(await a.query(request.sql), "true");
      const lookup = `select id from public.bookings where ${db.match(request)}`;
      const firstId = await a.query(lookup);
      assert.ok(/^[a-f0-9-]{36}$/.test(firstId));
      b.start(request.sql);
      await db.blocked(a, [b], true);
      assert.equal(await db.query(lookup), "");
      await a.query(rollback ? "rollback" : "commit");
      assert.equal(await b.finish(), String(rollback));
      const finalId = await db.query(lookup);
      assert.ok(/^[a-f0-9-]{36}$/.test(finalId));
      assert.equal(firstId !== finalId, rollback);
      await db.check();
    });
  });
}

async function available(db, hour, expected) {
  const result = await db.execute({
    sql: `select exists(select from jsonb_array_elements_text(
    public.r5_slots('s56-${db.ids.a}','${db.ids.n}','${db.day}',1,1)
  ) t(slot) where slot::timestamptz=${db.time(hour)})`,
  });
  assert.equal(result, expected ? "t" : "f");
}

for (const reverse of [false, true]) {
  test(`RACE-02 · 준비시간만 충돌, ${reverse ? "10:30" : "10:00"} 선점`, async () => {
    await scenario(async (db) => {
      const [first, next] = reverse ? ["10:30", "10:00"] : ["10:00", "10:30"];
      const winner = db.online(first);
      assert.deepEqual(await db.ordered(winner, db.online(next)), ["true", "r5_time"]);
      await db.expect(`select starts_at=${db.time(first)} from public.bookings where ${db.match(winner)}`);
      await available(db, next, false);
      await db.check();
    });
  });

  test(`RACE-03 · 준비 종료 경계, ${reverse ? "10:45" : "10:00"} 선점`, async () => {
    await scenario(async (db) => {
      const early = db.online("10:00"),
        late = db.online("10:45");
      assert.deepEqual(await db.ordered(...(reverse ? [late, early] : [early, late])), ["true", "true"]);
      await db.expect(`select exists(select from public.occupied_slots where slot_start=${db.time("10:45")}
        and booking_id=(select id from public.bookings where ${db.match(late)}))
        and (select occupied_until=${db.time("10:45")} from public.bookings where ${db.match(early)})`);
      await db.check({ bookings: 2, slots: 6 });
    });
  });
}

test("RACE-03 · 10시 예약 후 10:45 재조회", async () => {
  await scenario(async (db) => {
    assert.equal(await db.execute(db.online("10:00")), "true");
    await available(db, "10:45", true);
    await db.check();
  });
});

for (const [label, changes] of [
  ["전화 정규화", { phone: "010-0000 0000" }],
  ["다른 전화", { phone: "01000000001" }],
  ["다른 시간", { hour: "14:00" }],
  ["다른 토큰", { token: undefined }],
]) {
  test(`RACE-06 · ${label}`, async () => {
    await scenario(async (db) => {
      const original = db.online("10:00");
      const retry = db.online(changes.hour ?? "10:00", { ...original, ...changes });
      assert.equal(await db.execute(original), "true");
      assert.equal(await db.execute(retry), label === "전화 정규화" ? "false" : "r5_key");
      if (retry.token !== original.token) {
        assert.equal(
          await db.execute({ sql: `select public.r5_confirmation('${retry.token}',false) is null` }),
          "t",
        );
      }
      await db.expect(
        `select starts_at=${db.time("10:00")} from public.bookings where ${db.match(original)}`,
      );
      await db.check();
    });
  });
}

for (const first of ["10:00", "14:00"]) {
  test(`RACE-06 · 같은 키 다른 본문, ${first} 선점`, async () => {
    await scenario(async (db) => {
      const original = db.online(first);
      const changed = db.online(first === "10:00" ? "14:00" : "10:00", original);
      assert.deepEqual(await db.ordered(original, changed, { advisory: true }), ["true", "r5_key"]);
      await db.expect(`select starts_at=${db.time(first)} from public.bookings where ${db.match(original)}`);
      await db.check();
    });
  });
}

function contenders(db) {
  const { ids, time } = db;
  return {
    online: db.online("10:00"),
    manual: {
      role: "a",
      sql: `select 'true' from public.r6_manual('${ids.a}','${ids.n}',1,1,${time("10:00")},
      'Fixture','01000000000','phone','${randomUUID()}')`,
    },
    block: {
      role: "a",
      sql: `select 'true' from public.r6_block('${ids.a}','${randomUUID()}',
      ${time("10:00")},${time("10:45")},'Fixture')`,
    },
  };
}

async function checkWinner(db, winner) {
  const block = winner === "block";
  const table = block ? "public.blocks" : "public.bookings";
  await db.expect(`select starts_at=${db.time("10:00")} and
    ${block ? "released_at is null" : `source='${winner}' and status='confirmed'`}
    from ${table} where shop_id='${db.ids.a}'`);
  await db.check({ bookings: block ? 0 : 1, blocks: block ? 1 : 0 });
}

const kinds = ["online", "manual", "block"];
const collision = (kind) => (kind === "online" ? "r5_time" : "r6_time");
for (const first of kinds) {
  for (const second of kinds.filter((k) => k !== first)) {
    test(`RACE-04 · ${first} 선점 → ${second}`, async () => {
      await scenario(async (db) => {
        const calls = contenders(db);
        assert.deepEqual(await db.ordered(calls[first], calls[second]), ["true", collision(second)]);
        await checkWinner(db, first);
      });
    });
  }
}

test("RACE-04 · 온라인·수동·차단 동시 출발", async () => {
  await scenario(async (db) => {
    const calls = contenders(db);
    const results = await db.race(kinds.map((k) => calls[k]));
    const winner = kinds[results.indexOf("true")];
    assert.ok(winner);
    assert.deepEqual(
      results,
      kinds.map((k) => (k === winner ? "true" : collision(k))),
    );
    await checkWinner(db, winner);
  });
});

test("RACE-04 · A샵 미커밋 중 B샵 같은 시간 독립 커밋", async () => {
  await scenario(async (db) => {
    const a = db.online("10:00");
    const b = db.online("10:00", { shop: db.ids.b, service: db.ids.m });
    const [leader, other] = await db.connect(["service_role", "service_role"]);
    assert.equal(await leader.query(a.sql), "true");
    assert.equal(await other.query(b.sql, 5000), "true");
    await other.query("commit");
    await db.expect(`select exists(select from public.bookings where ${db.match(b)})
      and not exists(select from public.bookings where ${db.match(a)})`);
    await db.check();
    await leader.query("commit");
    await db.expect(`select count(*)=2 from public.bookings where (${db.match(a)}) or (${db.match(b)})`);
    await db.check({ bookings: 2, slots: 6 });
  });
});

async function create(db, call) {
  assert.equal(await db.execute(call), "true");
  const id = await db.query(`select id from public.bookings where ${db.match(call)}`);
  assert.ok(/^[a-f0-9-]{36}$/.test(id));
  return id;
}

async function completedBooking(db) {
  const id = await create(db, db.online("10:00"));
  await db.query(`begin;
    update public.bookings set starts_at=starts_at-interval '7 days',
      ends_at=ends_at-interval '7 days',occupied_until=occupied_until-interval '7 days'
    where shop_id='${db.ids.a}' and id='${id}';
    update public.occupied_slots set slot_start=slot_start-interval '7 days'
    where shop_id='${db.ids.a}' and booking_id='${id}';
    commit`);
  assert.equal(await db.execute({
    role: "a",
    sql: `select 'ok' from public.r6_change('${db.ids.a}','${id}',2,'complete',null,null,'${randomUUID()}')`,
  }), "ok");
  return id;
}

function correctStatus(db, id, key, reason) {
  return {
    role: "service_role",
    sql: `select 'ok' from public.r6_correct_status('${db.ids.u}','${db.ids.a}','${id}',3,'no_show','${reason}','${key}')`,
  };
}

for (const [label, sameKey, reason, expected] of [
  ["동일 요청", true, "Fixture reason", "ok"],
  ["동일 키의 다른 사유", true, "Different reason", "r6_key"],
  ["별도 키의 같은 버전", false, "Fixture reason", "r6_stale"],
]) {
  test(`OWN-08 · 미커밋 정정 뒤 ${label}`, async () => {
    await scenario(async (db) => {
      const id = await completedBooking(db);
      const key = randomUUID();
      const first = correctStatus(db, id, key, "Fixture reason");
      const next = correctStatus(db, id, sameKey ? key : randomUUID(), reason);
      assert.deepEqual(await db.ordered(first, next), ["ok", expected]);
      await db.expect(`select status='no_show' and revision=4 and deposit_status='not_required'
        and starts_at=${db.time("10:00")}-interval '7 days'
        and exists (select from public.booking_events where booking_id='${id}' and event_type='completed')
        and exists (select from public.booking_events where booking_id='${id}' and event_key='${key}'
          and event_type='corrected_to_no_show' and details->>'reason'='Fixture reason')
        from public.bookings where id='${id}'`);
      await db.check({ events: 3 });
    });
  });
}

test("OWN-08 · 선행 정정 롤백 후 동일 요청 적용", async () => {
  await scenario(async (db) => {
    const id = await completedBooking(db);
    const key = randomUUID();
    const call = correctStatus(db, id, key, "Fixture reason");
    const [leader, follower] = await db.connect([call.role, call.role]);
    assert.equal(await leader.query(call.sql), "ok");
    follower.start(call.sql);
    await db.blocked(leader, [follower]);
    await leader.query("rollback");
    assert.equal(await follower.finish(), "ok");
    await db.expect(`select status='no_show' and revision=4 from public.bookings where id='${id}'`);
    await db.expect(`select count(*)=1 from public.booking_events where booking_id='${id}'
      and event_key='${key}' and event_type='corrected_to_no_show'`);
    await db.check({ events: 3 });
  });
});

test("OWN-08 · 샵 행 잠금 해제 후에 처리 시각을 기록", async () => {
  await scenario(async (db) => {
    const id = await completedBooking(db);
    const key = randomUUID();
    const call = correctStatus(db, id, key, "Fixture reason");
    const [holder, actor] = await db.connect(["postgres", call.role]);
    assert.equal(await holder.query(`select 1 from public.shops where id='${db.ids.a}' for key share`), "1");
    actor.start(call.sql);
    await db.blocked(holder, [actor]);
    const stillWaitingAt = await db.query("select extract(epoch from clock_timestamp())");
    assert.match(stillWaitingAt, /^\d+\.\d+$/);
    await holder.query("commit");
    assert.equal(await actor.finish(), "ok");
    await db.expect(`select extract(epoch from created_at) > ${stillWaitingAt} from public.booking_events
      where shop_id='${db.ids.a}' and booking_id='${id}' and event_key='${key}'`);
    await db.check({ events: 3 });
  });
});

function change(db, id, operation, revision = 1) {
  const args = operation === "cancel" ? "null,'Fixture cancel'" : `${db.time("14:00")},null`;
  return {
    role: "a",
    sql: `select 'ok' from public.r6_change('${db.ids.a}','${id}',${revision},
    '${operation}',${args},'${randomUUID()}')`,
  };
}

for (const moving of [true, false]) {
  test(`RACE-09 · 14시 ${moving ? "이동" : "신규"} 선점`, async () => {
    await scenario(async (db) => {
      const id = await create(db, db.online("10:00"));
      const move = change(db, id, "move");
      const other = db.online("14:00");
      const results = moving ? await db.ordered(move, other) : await db.ordered(other, move);
      assert.deepEqual(results, moving ? ["ok", "r5_time"] : ["true", "r6_time"]);
      await db.expect(`select starts_at=${db.time(moving ? "14:00" : "10:00")}
        and revision=${moving ? 2 : 1} and duration_minutes=30 and buffer_minutes=15 and price_krw=30000
        and (select count(*) from public.booking_events where booking_id='${id}' and event_type='rescheduled')=${Number(moving)}
        from public.bookings where id='${id}'`);
      if (!moving)
        await db.expect(`select starts_at=${db.time("14:00")} from public.bookings where ${db.match(other)}`);
      await db.check({ bookings: moving ? 1 : 2, slots: moving ? 3 : 6, events: 2 });
    });
  });
}

for (const mode of ["순차 재전송", "취소와 재예약", "재예약과 과거 생성", "재예약과 과거 취소"]) {
  test(`DATA-03 · ${mode}`, async () => {
    await scenario(async (db) => {
      const x = db.online("10:00");
      const oldId = await create(db, x);
      const cancel = change(db, oldId, "cancel");
      const y = db.online("10:00", { service: db.ids.y });
      if (mode === "취소와 재예약") {
        assert.deepEqual(await db.ordered(cancel, y), ["ok", "true"]);
      } else {
        assert.equal(await db.execute(cancel), "ok");
        await db.check({ slots: 0, events: 2 });
        await available(db, "10:00", true);
        if (mode === "순차 재전송") assert.equal(await db.execute(y), "true");
        else {
          const replay = mode === "재예약과 과거 생성";
          assert.deepEqual(await db.ordered(y, replay ? x : cancel), ["true", replay ? "false" : "ok"]);
        }
      }
      await db.check({ bookings: 2, events: 3, slots: 4 });
      const newId = await db.query(`select id from public.bookings where ${db.match(y)}`);
      assert.ok(/^[a-f0-9-]{36}$/.test(newId) && oldId !== newId);
      assert.equal(await db.execute(cancel), "ok");
      assert.equal(await db.execute(x), "false");
      await available(db, "10:00", false);
      for (const [request, status, service] of [
        [x, "cancelled", "N"],
        [y, "confirmed", "Y"],
      ]) {
        const result = await db.execute({
          sql: `select (c->>'status')||'|'||(c->>'serviceName')
          from public.r5_confirmation('${request.token}',false) c`,
        });
        assert.equal(result, `${status}|${service}`);
      }
      await db.expect(`select (select id='${oldId}' and status='cancelled' and revision=2
        from public.bookings where ${db.match(x)})
        and (select count(*)=1 from public.booking_events where booking_id='${oldId}' and event_type='cancelled')
        and (select id='${newId}' and status='confirmed' and revision=1 and starts_at=${db.time("10:00")}
          and duration_minutes=45 and buffer_minutes=15 from public.bookings where ${db.match(y)})`);
      await db.check({ bookings: 2, events: 3, slots: 4 });
    });
  });
}

// Moving the fixture deadline also advances revision through the R6 trigger.
// Arm only after all contenders are connected. Compare both sides of T on the server.
// T leaves 4s for the actions that must finish before it; slow docker exec must not look like a failure.
async function arm(db, id, count = 1) {
  const revision = await db.query(`with deadline as materialized (select clock_timestamp()+interval '4s' as t)
    update public.bookings set deposit_due_at=t,created_at=t-interval '60min'
    from deadline where shop_id in ('${db.ids.a}','${db.ids.b}') and status='pending_deposit'
    returning revision`);
  assert.deepEqual(revision.split("\n"), Array(count).fill("2"));
  const due = `select clock_timestamp()>=deposit_due_at from public.bookings where id='${id}'`;
  return {
    before: async () => assert.equal(await db.query(due), "f", "대기 관찰 전 이미 기한 경과"),
    after: () => until(async () => (await db.query(due)) === "t", "DB 신고 기한 미도달", 8000),
    confirm: `select public.r7_record('${db.ids.a}','${id}',2,'confirm',5000,null,true,'${randomUUID()}')`,
    cancel: change(db, id, "cancel", 2).sql,
  };
}

async function depositState(db, id, status, deposit, followup, events) {
  await db.expect(`select status='${status}' and deposit_status='${deposit}'
    and money_followup_status='${followup}' and revision=${2 + events.length}
    and (select coalesce(array_agg(event_type order by event_type),'{}') from public.booking_events
      where booking_id='${id}' and event_type<>'created')=array[${events.map((e) => `'${e}'`)}]::text[]
    from public.bookings where id='${id}'`);
}

for (const action of ["confirm", "report", "cancel", "customer"]) {
  test(`PAY-07 · ${action} 대기 중 기한 경과`, async () => {
    await scenario(async (db) => {
      const request = db.online("10:00", { service: db.ids.f });
      const id = await create(db, request);
      const [holder, actor] = await db.connect(["postgres", ["report","customer"].includes(action) ? "service_role" : "a"]);
      const clock = await arm(db, id);
      const lock = `select 1 from public.shops where id='${db.ids.a}' for update`;
      assert.equal(await holder.query(lock), "1");
      actor.start(
        action === "report"
          ? `select public.r5_confirmation('${request.token}',true)->>'status'`
          : action === "customer" ? customerCancel(request).sql : clock[action],
      );
      await db.blocked(holder, [actor]);
      await clock.before();
      await clock.after();
      await holder.query("commit");
      assert.equal(
        await actor.finish(),
        { confirm: "r7_stale", report: "expired", cancel: "r6_stale", customer: "closed" }[action],
      );

      // No confirmation/detail RPC here: reading through those can itself expire the hold.
      const report = action === "report";
      const cancelled = action === "cancel";
      const expired = () =>
        depositState(
          db,
          id,
          "expired",
          "awaiting_transfer",
          report ? "review_needed" : "none",
          report ? ["deposit_reported_late", "expired"] : ["expired"],
        );
      if (cancelled) await depositState(db, id, "pending_deposit", "awaiting_transfer", "none", []);
      else await expired();
      const count = report ? 3 : 2;
      await db.check(cancelled ? {} : { slots: 0, events: count, notices: count });
      await holder.begin("postgres");
      await holder.query(lock);
      assert.equal(
        await holder.query(`select r7_private.expire_shop('${db.ids.a}',clock_timestamp(),100)`),
        cancelled ? "1" : "0",
      );
      await holder.query("commit");
      await expired();
      await db.check({ slots: 0, events: count, notices: count });
    });
  });
}

// expire_due() is global. Prove a dedicated local DB in the very snapshot the batch will use.
// Reject any other shop, installed scheduler, or unidentified DB client/worker. The image
// starts a cron launcher even without an installed cron extension.
// An autovacuum worker is a server-internal maintenance process with no role and no application
// name. It cannot create shops or call expire_due(), and CI observed one right after test data was
// committed. Any other internal or client process stays rejected.
// Fail closed: when this cannot be proven, never run expire_due() and fail the test (no skip),
// because a skipped required check must not look like success.
// Isolation differs from production on purpose: the scheduled job runs at READ COMMITTED, but the
// batch here runs at REPEATABLE READ so that this check and expire_due() read one snapshot. A shop
// created after the snapshot is invisible to the call, which closes the check-then-act gap. In these
// scenarios the outcome is the same, because FOR UPDATE SKIP LOCKED skips a locked shop without
// waiting under either level.
async function dedicated(db, batch) {
  await batch.query("begin isolation level repeatable read");
  const known = `application_name='${db.run}'
        or (backend_type='pg_cron launcher' and application_name='pg_cron scheduler')
        or (backend_type like 'pg_net % worker' and application_name like 'pg_net %')
        or (backend_type='autovacuum worker' and usename is null and application_name='')
        or (backend_type='client backend' and (
          (usename='authenticator' and application_name like 'PostgREST %' and state='idle')
          or (usename='supabase_admin' and application_name in ('supabase_mt_realtime','cluster_node_realtime@127.0.0.1'))
          or (usename in ('supabase_auth_admin','supabase_storage_admin') and state='idle')
        ))`;
  const state = await batch.query(`select
    (select count(*) from public.shops where id not in ('${db.ids.a}','${db.ids.b}'))
    || '|' || (case when exists(select from pg_extension where extname='pg_cron')
      or to_regclass('cron.job') is not null then 1 else 0 end)
    || '|' || (select count(*) from pg_stat_activity where datname=current_database()
      and (${known}) is not true)`);
  let unidentified = "";
  if (state.split("|")[2] !== "0") {
    // Identify only: PID, role, type, name, state and timing. Never the query text, address or client data.
    unidentified = await batch.query(`select string_agg(
      'pid=' || pid || ' user=' || coalesce(usename, '-') || ' type=' || coalesce(backend_type, '-')
        || ' app=' || left(coalesce(application_name, '-'), 60) || ' state=' || coalesce(state, '-')
        || ' wait=' || coalesce(wait_event_type, '-') || '/' || coalesce(wait_event, '-')
        || ' started_s_ago=' || coalesce(extract(epoch from clock_timestamp() - backend_start)::int::text, '-')
        || ' state_s_ago=' || coalesce(extract(epoch from clock_timestamp() - state_change)::int::text, '-'),
      '; ' order by pid) from pg_stat_activity
      where datname=current_database() and (${known}) is not true`);
  }
  assert.equal(
    state,
    "0|0|0",
    `전용 시험 DB 확인 실패(타 샵|cron|미확인 백엔드): expire_due를 실행하지 않음. 기존 로컬 데이터는 삭제하지 말고 타 샵과 다른 DB 클라이언트를 확인한 뒤 전용 시험 DB에서 재실행${
      unidentified ? ` · 미확인 백엔드: ${unidentified}` : ""
    }`,
  );
}

for (const first of ["confirm", "cancel", "expire"]) {
  test(`PAY-06 · ${first} 선점, 승인·취소·정기 만료`, async () => {
    await scenario(async (db) => {
      const id = await create(db, db.online("10:00", { service: db.ids.f }));
      const extra = await create(db, db.online("14:00", { service: db.ids.f }));
      const other = await create(db, db.online("10:00", { shop: db.ids.b, service: db.ids.g }));
      const [approve, cancel, batch] = await db.connect(["a", "a", "batch"]);
      const clock = await arm(db, id, 3);
      const expire = "select r7_private.expire_due()";
      const expired = (target) =>
        depositState(db, target, "expired", "awaiting_transfer", "none", ["expired"]);
      if (first === "expire") {
        await clock.after();
        await dedicated(db, batch);
        assert.equal(await batch.query(expire), "3");
        approve.start(clock.confirm);
        cancel.start(clock.cancel);
        await db.blocked(batch, [approve, cancel]);
        await batch.query("commit");
        assert.deepEqual(await Promise.all([approve.finish(), cancel.finish()]), ["r7_stale", "r6_stale"]);
        await expired(id);
      } else {
        const confirming = first === "confirm";
        const [leader, next] = confirming ? [approve, cancel] : [cancel, approve];
        assert.equal(await leader.query(clock[first]), confirming ? "deposit_verified" : "ok");
        next.start(confirming ? clock.cancel : clock.confirm);
        await db.blocked(leader, [next]);
        await clock.before();
        await clock.after();
        await dedicated(db, batch);
        assert.equal(await batch.query(expire, 5000), "1");
        await batch.query("commit");
        await expired(other);
        await depositState(db, extra, "pending_deposit", "awaiting_transfer", "none", []);
        await db.check({ bookings: 3, slots: 6, events: 4, notices: 4 });
        await leader.query("commit");
        assert.equal(await next.finish(), confirming ? "r6_stale" : "r7_stale");
        if (confirming) await depositState(db, id, "confirmed", "verified", "none", ["deposit_verified"]);
        else await depositState(db, id, "cancelled", "awaiting_transfer", "review_needed", ["cancelled"]);
        if (confirming) await depositState(db, extra, "pending_deposit", "awaiting_transfer", "none", []);
        else await expired(extra);
        await db.check({
          bookings: 3,
          slots: confirming ? 6 : 0,
          events: confirming ? 5 : 6,
          notices: confirming ? 4 : 5,
        });
        await dedicated(db, batch);
        // A stale r7_record still commits its own expiry sweep. A stale cancel rolls it back.
        assert.equal(await batch.query(expire), confirming ? "1" : "0");
        await batch.query("commit");
      }
      await expired(extra);
      await expired(other);
      await db.check({
        bookings: 3,
        slots: first === "confirm" ? 3 : 0,
        events: 6,
        notices: first === "expire" ? 6 : 5,
      });
    });
  });
}

// The slot PK also queues a writer behind an uncommitted one, and R6 reports that collision as
// r6_time, so a plain contest cannot tell the shop row lock from the unique index. Pin the shop
// lock itself: the holder takes only that row, then each writer asks for a free time, so nothing
// but the shop row can make it wait.
// The holder uses FOR KEY SHARE, not FOR UPDATE. FOR UPDATE conflicts with every row lock mode,
// including the FOR KEY SHARE that the foreign-key check of the later INSERT takes on the shop
// row, so the writer would wait even if the product lost its explicit FOR UPDATE. FOR KEY SHARE
// conflicts with FOR UPDATE only (not with the FK check), so a wait proves the explicit lock.
for (const kind of ["online", "manual", "block", "move"]) {
  test(`RACE-04 · ${kind} 호출은 샵 행 잠금만으로 대기`, async () => {
    await scenario(async (db) => {
      let call = contenders(db)[kind];
      if (kind === "move") call = change(db, await create(db, db.online("10:00")), "move");
      const [holder, actor] = await db.connect(["postgres", call.role]);
      assert.equal(await holder.query(`select 1 from public.shops where id='${db.ids.a}' for key share`), "1");
      actor.start(call.sql);
      await db.blocked(holder, [actor]);
      await holder.query("commit");
      assert.equal(await actor.finish(), kind === "move" ? "ok" : "true");
      if (kind === "move") {
        await db.expect(`select starts_at=${db.time("14:00")} and revision=2
          from public.bookings where shop_id='${db.ids.a}'`);
        await db.check({ slots: 3, events: 2 });
      } else {
        await checkWinner(db, kind);
      }
    });
  });
}

// DATA-01 negative controls. check() expects zeros in its mismatch columns, so a query that is
// blind (wrong join, filter typo) would pass every other test. Break one fact per rolled-back
// transaction and require the matching column to react. The owner-exclusivity, duplicate and
// booking end/occupied-until columns are guarded by CHECK and primary key constraints and cannot be
// broken without DDL, so only the created-event key branch of column 3 is exercised here.
test("DATA-01 · 대조 쿼리가 어긋난 원장을 검출", async () => {
  await scenario(async (db) => {
    const { ids, time } = db;
    assert.equal(await db.execute(db.online("10:00")), "true");
    const block = {
      role: "a",
      sql: `select 'true' from public.r6_block('${ids.a}','${randomUUID()}',${time("14:00")},${time("15:00")},'Fixture')`,
    };
    assert.equal(await db.execute(block), "true");
    const clean = { bookings: 1, blocks: 1, slots: 7 };
    await db.check(clean);

    const slot = (hour) => `shop_id='${ids.a}' and slot_start=${time(hour)}`;
    // [missing, extra, booking/event mismatch, owner, duplicate, notification link, then counts]
    const controls = [
      [
        "예약 슬롯 시각 +15분",
        `update public.occupied_slots set slot_start=slot_start+interval '15 min' where ${slot("10:30")}`,
        [1, 1, 0, 0, 0, 0, 1, 1, 7, 1, 1, 1],
      ],
      [
        "예약 슬롯 누락",
        `delete from public.occupied_slots where ${slot("10:30")}`,
        [1, 0, 0, 0, 0, 0, 1, 1, 6, 1, 1, 1],
      ],
      [
        "여분 슬롯",
        `insert into public.occupied_slots (shop_id, slot_start, booking_id)
          select shop_id, ${time("11:00")}, id from public.bookings where shop_id='${ids.a}'`,
        [0, 1, 0, 0, 0, 0, 1, 1, 8, 1, 1, 1],
      ],
      [
        "차단 슬롯 누락",
        `delete from public.occupied_slots where ${slot("14:30")}`,
        [1, 0, 0, 0, 0, 0, 1, 1, 6, 1, 1, 1],
      ],
      [
        "해제된 차단에 점유 잔존",
        `update public.blocks set released_at=clock_timestamp() where shop_id='${ids.a}'`,
        [0, 4, 0, 0, 0, 0, 1, 1, 7, 1, 1, 1],
      ],
      [
        "슬롯 소유자 오기재(예약→차단)",
        `update public.occupied_slots set booking_id=null,
          block_id=(select id from public.blocks where shop_id='${ids.a}') where ${slot("10:30")}`,
        [1, 1, 0, 0, 0, 0, 1, 1, 7, 1, 1, 1],
      ],
      [
        "created 이벤트 키 불일치",
        `update public.booking_events set event_key=gen_random_uuid()
          where shop_id='${ids.a}' and event_type='created'`,
        [0, 0, 1, 0, 0, 0, 1, 1, 7, 1, 1, 1],
      ],
      [
        "알림 작업 누락",
        `delete from r8_private.jobs where shop_id='${ids.a}'`,
        [0, 0, 0, 0, 0, 1, 1, 1, 7, 1, 1, 0],
      ],
      [
        "알림 수신함·작업 누락",
        `delete from r8_private.jobs where shop_id='${ids.a}'; delete from r8_private.inbox where shop_id='${ids.a}'`,
        [0, 0, 0, 0, 0, 1, 1, 1, 7, 1, 0, 0],
      ],
    ];
    for (const [label, mutation, expected] of controls) {
      const [c] = await db.connect(["postgres"]);
      await c.query(mutation);
      assert.equal(await c.query(db.assertions), expected.join("|"), `DATA-01 음성 대조군: ${label}`);
      await c.query("rollback");
      await c.close();
    }
    await db.check(clean); // Every control rolled back.
  });
});

function customerCancel(request) {
  return { role: "service_role", sql: `select public.customer_cancel('${request.token}')->>'cancelResult'` };
}

for (const [first, next, results, deposit, events] of [
  ["customer", "customer", ["cancelled", "already_cancelled"], "awaiting_transfer", ["cancelled"]],
  ["customer", "owner", ["cancelled", "r6_stale"], "awaiting_transfer", ["cancelled"]],
  ["owner", "customer", ["ok", "already_cancelled"], "awaiting_transfer", ["cancelled"]],
  ["customer", "approve", ["cancelled", "r7_stale"], "awaiting_transfer", ["cancelled"]],
  ["approve", "customer", ["deposit_verified", "closed"], "verified", ["deposit_verified"]],
  ["customer", "report", ["cancelled", "cancelled"], "awaiting_transfer", ["cancelled", "deposit_reported_late"]],
  ["report", "customer", ["pending_deposit", "cancelled"], "reported", ["cancelled", "deposit_reported"]],
]) {
  test(`WEB-07 · ${first} 선점 → ${next}`, async () => {
    await scenario(async (db) => {
      // Approval changes eligibility while the customer waits for the shop lock.
      await db.query(`update public.shops set cancellation_notice_minutes=5760 where id='${db.ids.a}'`);
      const request = db.online("10:00", { service: db.ids.f });
      const id = await create(db, request);
      const actions = {
        customer: customerCancel(request),
        owner: change(db, id, "cancel"),
        approve: { role: "a", sql: `select public.r7_record('${db.ids.a}','${id}',1,'confirm',5000,null,true,'${randomUUID()}')` },
        report: { role: "service_role", sql: `select public.r5_confirmation('${request.token}',true)->>'status'` },
      };
      assert.deepEqual(await db.ordered(actions[first], actions[next]), results);
      const confirmed = first === "approve";
      await db.expect(`select status='${confirmed ? "confirmed" : "cancelled"}' and deposit_status='${deposit}'
        and money_followup_status='${confirmed ? "none" : "review_needed"}' and revision=${1 + events.length}
        and (select array_agg(event_type order by event_type) from public.booking_events
          where booking_id='${id}' and event_type<>'created')=array[${events.map((e) => `'${e}'`)}]::text[]
        from public.bookings where id='${id}'`);
      await db.check({
        slots: confirmed ? 3 : 0, events: 1 + events.length,
        notices: confirmed || first === "owner" ? 1 : 1 + events.length,
      });
    });
  });
}

test("WEB-07 · 만료 배치가 먼저 점유 해제 후 대기 중인 고객 취소", async () => {
  await scenario(async (db) => {
    const request = db.online("10:00", { service: db.ids.f });
    const id = await create(db, request);
    const [batch, customer] = await db.connect(["batch", "service_role"]);
    const clock = await arm(db, id);
    await clock.after();
    await dedicated(db, batch);
    assert.equal(await batch.query("select r7_private.expire_due()"), "1");
    customer.start(customerCancel(request).sql);
    await db.blocked(batch, [customer]);
    await batch.query("commit");
    assert.equal(await customer.finish(), "closed");
    await depositState(db, id, "expired", "awaiting_transfer", "none", ["expired"]);
    await db.check({ slots: 0, events: 2, notices: 2 });
  });
});

test("WEB-07 · 재예약이 샵 잠금을 보유한 동안 과거 취소와 생성 재시도", async () => {
  await scenario(async (db) => {
    const old = db.online("10:00");
    const replacement = db.online("10:00", { service: db.ids.f });
    await create(db, old);
    assert.equal(await db.execute(customerCancel(old)), "cancelled");
    const [writer, cancel, createAgain] = await db.connect(["service_role", "service_role", "service_role"]);
    assert.equal(await writer.query(replacement.sql), "true");
    cancel.start(customerCancel(old).sql);
    createAgain.start(old.sql);
    await db.blocked(writer, [cancel, createAgain]);
    await writer.query("commit");
    assert.deepEqual(await Promise.all([cancel.finish(), createAgain.finish()]), ["already_cancelled", "false"]);
    await db.expect(`select status='pending_deposit' and revision=1 from public.bookings where ${db.match(replacement)}`);
    await db.check({ bookings: 2, slots: 3, events: 3, notices: 3 });
  });
});
