import assert from "node:assert/strict";
import { randomUUID, randomInt } from "node:crypto";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { scenario } from "./concurrency-session.mjs";

const h = (i) => `sha256(int4send(${i}))`;
const run = (body) => scenario(body, true);
const status = (sql) => `select (${sql})->>'status'`;
const lockShop = (shop) => `select 1 from public.shops where id='${shop}' for update`;
const dbTime = "lookup_private.period_start(clock_timestamp(),";
async function booking(db, second = false, i = 0, paid = false) {
  const shop = second ? db.ids.b : db.ids.a;
  const phone = `010${randomInt(10000000, 99999999)}`;
  const service = second ? db.ids.m : paid ? db.ids.f : db.ids.n;
  const b = db.online(`${10 + i}:00`, { shop, service, phone, i });
  assert.equal(await db.execute(b), "true");
  return { ...b, phone, i, flow: randomUUID(), key: randomUUID(), number: randomInt(1000, 1000000) };
}
async function ticket(db, b, g, op) {
  const id = await db.query(
    `select public.lookup_admit_ip('${op}',${h(b.number + 1)},1,1,'${b.flow}',${g},${h(40)})->>'ticket'`,
  );
  assert.ok(/^[0-9a-f-]{36}$/.test(id), "인입 승인 실패");
  return id;
}
async function ask(db, b, g = 1) {
  const id = await ticket(db, b, g, g === 1 ? "request" : "resend");
  return `public.lookup_request('${id}','${g === 1 ? b.key : randomUUID()}','${b.shop}','s56-${b.shop}',
    'Fixture ${b.i}','${b.phone}',${h(41)},${h(42)},${h(b.number)},${h(100 + g)})`;
}
async function approve(db, b) {
  const sql = await ask(db, b);
  assert.equal(await db.execute({ sql: status(sql) }), "accepted");
}
async function verify(db, b, s = 60, g = 1) {
  const id = await ticket(db, b, g, "verify");
  return `select public.lookup_verify('${id}','${b.shop}','s56-${b.shop}','Fixture ${b.i}','${b.phone}',
    ${h(41)},${h(42)},${h(100 + g)},${h(s)},${h(s + 1)},${h(s + 2)})`;
}

for (const end of ["commit", "rollback"]) {
  test(`FIND-61 · A샵 장기 잠금과 B샵 승인 · ${end}`, () =>
    run(async (db) => {
      const a = await booking(db),
        b = await booking(db, true);
      const sa = status(await ask(db, a)),
        sb = status(await ask(db, b));
      const [owner, first, other] = await db.connect(["batch", "service_role", "service_role"]);
      await owner.query(`begin; ${lockShop(a.shop)}`);
      const start = performance.now();
      first.start(sa);
      const pending = await first.result;
      const aWait = performance.now() - start;
      assert.equal(pending.value, "retry");
      // Leave the first transaction open. Its subtransaction must have released all locks.
      await db.expect("select not exists(select from lookup_private.send_budgets)");
      const bStart = performance.now();
      other.start(sb);
      const early = await Promise.race([other.result, delay(500).then(() => null)]);
      const wait = performance.now() - bStart;
      assert.ok(early, "A샵 잠금이 전역 승인을 막음");
      assert.equal(await other.finish(), "accepted");
      await delay(500);
      await owner.query(end);
      assert.equal(await first.finish(), "retry");
      assert.equal(await db.execute({ sql: sa }), "accepted");
      console.log(`A ${Math.round(aWait)}ms · B ${Math.round(wait)}ms · 선행 완료 ${Boolean(early)}`);
      await db.expect("select sum(used)=4 from lookup_private.send_budgets");
    }));
}

for (const [month, day] of [
  [899, 0],
  [39, 39],
  [899, 39],
]) {
  test(`FIND-30 · 월 ${month} 일 ${day} 선점`, () =>
    run(async (db) => {
      const a = await booking(db),
        b = await booking(db, true);
      await db.query(`insert into lookup_private.send_budgets values
      ('month',${dbTime}'month'),${month}),('day',${dbTime}'day'),${day})`);
      const calls = [{ sql: status(await ask(db, a)) }, { sql: status(await ask(db, b)) }];
      assert.deepEqual((await db.race(calls)).sort(), ["accepted", "stopped"]);
      await db.expect(`select count(*)=2 and bool_and(used=case period when 'month' then ${month + 1} else ${day + 1} end)
      from lookup_private.send_budgets`);
      await db.expect("select count(*)=1 from lookup_private.send_attempts");
      await db.expect("select count(*)=1 from lookup_private.flows");
    }));
}

for (const end of ["commit", "rollback"]) {
  test(`FIND-31/55 · 동일 키 선점 ${end}`, () =>
    run(async (db) => {
      const b = await booking(db);
      const sql1 = await ask(db, b),
        sql2 = await ask(db, b);
      const [x, y] = await db.connect(["service_role", "service_role"]);
      assert.equal(await x.query(`select ${sql1} ? 'attempt'`), "t");
      y.start(`select ${sql2} ? 'attempt'`);
      await db.blocked(x, [y], true);
      await x.query(end);
      assert.equal(await y.finish(), end === "commit" ? "f" : "t");
      await db.expect("select count(*)=1 from lookup_private.send_attempts");
      await db.expect("select sum(used)=2 from lookup_private.send_budgets");
    }));
}

test("FIND-12 · 같은 OTP 동시 소비", () =>
  run(async (db) => {
    const b = await booking(db);
    await approve(db, b);
    const result = await db.race([{ sql: await verify(db, b) }, { sql: await verify(db, b, 70) }]);
    assert.deepEqual(result.sort(), ["restart", "verified"]);
    await db.expect("select count(*)=1 from lookup_private.sessions");
    await db.expect("select count(*)=1 from lookup_private.session_bookings");
    await db.check();
  }));

for (const resendFirst of [true, false]) {
  test(`FIND-54 · ${resendFirst ? "재전송" : "인증"} 선행`, () =>
    run(async (db) => {
      const b = await booking(db);
      await approve(db, b);
      await db.query("update lookup_private.flows set issued_at=clock_timestamp()-interval '61 seconds'");
      const resend = { sql: status(await ask(db, b, 2)) },
        check = { sql: await verify(db, b) };
      const results = await db.ordered(...(resendFirst ? [resend, check] : [check, resend]));
      assert.deepEqual(results, [resendFirst ? "accepted" : "verified", resendFirst ? "restart" : "invalid"]);
      await db.expect(`select count(*)=${resendFirst ? 0 : 1} from lookup_private.sessions`);
      await db.expect(`select count(*)=${resendFirst ? 2 : 1} from lookup_private.send_attempts`);
      if (resendFirst) {
        await db.expect(`select public.lookup_claim_send(id,flow_id,generation) is null
        from lookup_private.send_attempts where generation=1`);
      }
    }));
}

test("FIND-34 · 실행권 중복 획득 거절", () =>
  run(async (db) => {
    const b = await booking(db);
    await approve(db, b);
    const id = await db.query("select id from lookup_private.send_attempts");
    const sql = `select public.lookup_claim_send('${id}','${b.flow}',1) is not null`;
    assert.deepEqual((await db.race([{ sql }, { sql }])).sort(), ["f", "t"]);
    await db.expect("select sum(used)=2 from lookup_private.send_budgets");
  }));

for (const action of ["cancel", "confirm", "create", "expire"]) {
  for (const first of [true, false]) {
    test(`FIND-61 · ${action} / 검증 · ${first ? "기존 작업" : "검증"} 선행`, () =>
      run(async (db) => {
        const b = await booking(db, false, 0, true);
        await approve(db, b);
        const id = await db.query("select id from public.bookings");
        const next = db.online("11:00");
        const check = { sql: await verify(db, b) };
        const ops = {
          cancel: {
            sql: `select public.customer_cancel('${b.token}')->>'cancelResult'`,
            result: "cancelled",
          },
          confirm: {
            role: "a",
            sql: `select public.r7_record('${b.shop}','${id}',1,'confirm',5000,null,true,'${randomUUID()}')`,
            result: "deposit_verified",
          },
          create: { ...next, result: "true" },
          expire: {
            role: "postgres",
            sql: `${lockShop(b.shop)};select r7_private.expire_shop('${b.shop}',clock_timestamp(),100)`,
            result: "1\n1",
          },
        };
        if (action === "expire") await db.query("update public.bookings set deposit_due_at=created_at");
        const op = ops[action];
        const results = await db.ordered(...(first ? [op, check] : [check, op]));
        assert.deepEqual(results, first ? [op.result, "verified"] : ["verified", op.result]);
        await db.expect(
          `select count(*)=1 and bool_and(booking_id='${id}') from lookup_private.session_bookings`,
        );
        const closed = ["cancel", "expire"].includes(action);
        await db.check({
          bookings: action === "create" ? 2 : 1,
          events: 2,
          slots: closed ? 0 : action === "create" ? 6 : 3,
          notices: action === "confirm" ? 1 : 2,
        });
      }));
  }
}

test("FIND-16/68 · 검증 잠금 대기 도중 OTP 만료", () =>
  run(async (db) => {
    const b = await booking(db);
    await approve(db, b);
    const sql = await verify(db, b);
    const [owner, actor] = await db.connect(["postgres", "service_role"]);
    await owner.query(lockShop(b.shop));
    await db.query("update lookup_private.flows set issued_at=clock_timestamp()-interval '179 seconds'");
    actor.start(sql);
    await db.blocked(owner, [actor]);
    await db.expect("select clock_timestamp()<issued_at+interval '3 minutes' from lookup_private.flows");
    await delay(1050);
    await owner.query("commit");
    assert.equal(await actor.finish(), "invalid");
    await db.expect("select count(*)=0 from lookup_private.sessions");
  }));

test("FIND-56 · 잠긴 만료 행 건너뛰기와 재실행", () =>
  run(async (db) => {
    const b = await booking(db);
    await approve(db, b);
    await db.query("update lookup_private.flows set issued_at=clock_timestamp()-interval '4 minutes'");
    const [holder, job] = await db.connect(["postgres", "postgres"]);
    await holder.query("select 1 from lookup_private.flows for update");
    assert.equal(await job.query("select lookup_private.cleanup('codes')"), "0");
    await holder.query("rollback");
    assert.equal(await job.query("select lookup_private.cleanup('codes')"), "1");
    await job.query("commit");
    await db.expect("select code_hmac is null from lookup_private.flows");
    await db.expect("select sum(used)=2 from lookup_private.send_budgets");
  }));

for (const logoutFirst of [true, false]) {
  test(`FIND-17/61 · ${logoutFirst ? "종료" : "재인증"} 선행`, () =>
    run(async (db) => {
      const a = await booking(db),
        b = await booking(db, true);
      await approve(db, a);
      await approve(db, b);
      assert.equal(await db.execute({ sql: await verify(db, a) }), "verified");
      const logout = { sql: `select public.lookup_revoke(${h(60)},${h(61)},'${a.shop}')` };
      const replace = { sql: await verify(db, b, 70) };
      const [leader, waiter] = await db.connect(["service_role", "service_role"]);
      const result = await leader.query(logoutFirst ? logout.sql : replace.sql);
      waiter.start(logoutFirst ? replace.sql : logout.sql);
      await db.blocked(leader, [waiter]);
      await leader.query("commit");
      const second = await waiter.finish();
      assert.equal(logoutFirst ? second : result, "verified");
      await db.expect(
        `select count(*)=1 and bool_and(shop_id='${b.shop}') from lookup_private.sessions where revoked_at is null`,
      );
      await db.expect(
        `select count(*)=1 and bool_and(shop_id='${b.shop}') from lookup_private.session_bookings`,
      );
    }));
}

test("FIND-36 · 동일 샵의 마지막 요청 1회", () =>
  run(async (db) => {
    const a = await booking(db),
      b = await booking(db, false, 1);
    await db.query(`insert into lookup_private.rate_limits(kind,subject,seconds,starts_at,used,ends_at)
    select 4,uuid_send('${a.shop}'),86400,d,29,d+interval '24 hours' from
    (select date_trunc('day',clock_timestamp(),'Asia/Seoul') d) x`);
    const result = await db.race([{ sql: status(await ask(db, a)) }, { sql: status(await ask(db, b)) }]);
    assert.deepEqual(result.sort(), ["accepted", "limited"]);
    await db.expect("select sum(used)=2 from lookup_private.send_budgets");
  }));

test("FIND-28/68 · 샵 주소 교체 후 승인 재판정", () =>
  run(async (db) => {
    const b = await booking(db);
    const sql = status(await ask(db, b));
    const [owner, actor] = await db.connect(["postgres", "service_role"]);
    await owner.query(`update public.shops set slug='temporary-fixture' where id='${b.shop}'`);
    assert.equal(await actor.query(sql), "retry");
    await owner.query("commit");
    assert.equal(await actor.query(sql), "invalid");
    await actor.query("commit");
    await db.expect("select not exists(select from lookup_private.send_attempts)");
    await db.query(`update public.shops set slug='s56-${b.shop}' where id='${b.shop}'`);
  }));

test("FIND-65 · 다른 브라우저의 실코드 오답 5회와 발송 승인", () =>
  run(async (db) => {
    const b = await booking(db);
    await approve(db, b);
    const [first, next] = await db.connect(["service_role", "service_role"]);
    const initial = await verify(db, b);
    const wrong = initial.replace(h(101), h(0));
    await db.query(`insert into lookup_private.rate_limits(kind,subject,seconds,starts_at,failures,ends_at)
    values(6,${h(b.number)},1800,'epoch',array_fill(clock_timestamp(),array[4]),clock_timestamp()+interval '30 minutes')`);
    const second = { ...b, key: randomUUID(), flow: randomUUID() };
    const sql = status((await ask(db, second)).replace(h(41), h(999)));
    assert.equal(await first.query(wrong), "invalid");
    next.start(sql);
    await db.blocked(first, [next]);
    await first.query("commit");
    assert.equal(await next.finish(), "accepted");
    await db.expect(
      "select blocked_until>now() and cardinality(failures)=5 from lookup_private.rate_limits where kind=6",
    );
    await db.expect(`select failed_count=1 from lookup_private.flows where id='${b.flow}'`);
    await db.expect(`select code_hmac is null from lookup_private.flows where id='${second.flow}'`);
    await db.expect("select sum(used)=2 from lookup_private.send_budgets");
    await db.expect("select count(*)=1 from lookup_private.send_attempts");
  }));

for (const claimFirst of [true, false]) {
  test(`FIND-34/65 · 실행권과 번호 차단 경합 · ${claimFirst ? "실행권" : "5번째 오답"} 선행`, () =>
    run(async (db) => {
      // Distinct flows make the shared number row the point of contention.
      const active = await booking(db);
      const pending = { ...active, key: randomUUID(), flow: randomUUID() };
      await approve(db, active);
      await approve(db, pending);
      const wrong = async () => (await verify(db, active)).replace(h(101), h(0));
      for (let i = 0; i < 4; i++) assert.equal(await db.execute({ sql: await wrong() }), "invalid");
      await db.expect(`select cardinality(failures)=4 and blocked_until is null
        from lookup_private.rate_limits where kind=6 and subject=${h(active.number)}`);
      const id = await db.query(
        `select id from lookup_private.send_attempts where flow_id='${pending.flow}'`,
      );
      const claim = { sql: `select public.lookup_claim_send('${id}','${pending.flow}',1) is not null` };
      const fifth = { sql: await wrong() };
      // ordered observes the wait through pg_blocking_pids before committing the leader.
      const results = await db.ordered(...(claimFirst ? [claim, fifth] : [fifth, claim]));
      assert.deepEqual(results, claimFirst ? ["t", "locked"] : ["locked", "f"]);
      assert.equal(await db.execute(claim), "f");
      await db.expect(`select state='${claimFirst ? "claimed" : "skipped"}' and (claim is not null)=${claimFirst}
        from lookup_private.send_attempts where id='${id}'`);
      await db.expect(`select failed_count=5 and closed_at is not null and code_hmac is null
        from lookup_private.flows where id='${active.flow}'`);
      await db.expect(`select failed_count=0 and closed_at is null
        from lookup_private.flows where id='${pending.flow}'`);
      await db.expect(`select cardinality(failures)=5 and blocked_until=failures[5]+interval '30 minutes'
        from lookup_private.rate_limits where kind=6 and subject=${h(active.number)}`);
      await db.expect("select count(*)=2 from lookup_private.send_attempts");
      await db.expect("select count(*)=2 and bool_and(used=2) from lookup_private.send_budgets");
      await db.expect("select not exists(select from lookup_private.sessions)");
      await db.check();
    }));
}

const sessionArgs = (b) => `${h(60)},${h(41)},${h(61)},'s56-${b.shop}'`;
const listing = (b) => `public.lookup_list(${sessionArgs(b)},${h(62)})`;
const logout = (b) => `select public.lookup_logout(${sessionArgs(b)},false)`;
for (const action of ["logout", "replace", "cancel", "confirm", "move", "expire", "logout-replace"]) {
  for (const first of [true, false]) {
    test(`FIND-17/61 F · ${action} · 조회/종료 선행 ${first}`, () =>
      run(async (db) => {
        const b = await booking(db, false, 0, true);
        await approve(db, b);
        assert.equal(await db.execute({ sql: await verify(db, b) }), "verified");
        const id = await db.query("select id from public.bookings");
        let op;
        if (action.endsWith("replace")) {
          const other = await booking(db, true);
          await approve(db, other);
          op = { sql: await verify(db, other, 70), result: "verified" };
        } else if (action === "logout") op = { sql: logout(b), result: "t" };
        else if (action === "cancel")
          op = { sql: `select public.customer_cancel('${b.token}')->>'cancelResult'`, result: "cancelled" };
        else if (action === "confirm")
          op = {
            role: "a",
            sql: `select public.r7_record('${b.shop}','${id}',1,'confirm',5000,null,true,'${randomUUID()}')`,
            result: "deposit_verified",
          };
        else if (action === "move")
          op = {
            role: "a",
            sql: `select 'ok' from public.r6_change('${b.shop}','${id}',1,'move',${db.time("14:00")},null,'${randomUUID()}')`,
            result: "ok",
          };
        else {
          await db.query("update public.bookings set deposit_due_at=created_at");
          op = {
            role: "postgres",
            sql: `${lockShop(b.shop)};select r7_private.expire_shop('${b.shop}',clock_timestamp(),100)`,
            result: "1\n1",
          };
        }
        const read = {
          sql:
            action === "logout-replace"
              ? logout(b)
              : `select coalesce(j#>>'{upcoming,0,status}',j#>>'{ended,0,status}',j->>'status') from (select ${listing(b)} j) x`,
        };
        const values = await db.ordered(...(first ? [read, op] : [op, read]));
        assert.equal(values[first ? 1 : 0], op.result);
        const after = {
          logout: "expired",
          replace: "expired",
          confirm: "confirmed",
          move: "pending_deposit",
          cancel: "cancelled",
          expire: "expired",
          "logout-replace": "t",
        };
        assert.equal(
          values[first ? 0 : 1],
          first && !["expire", "logout-replace"].includes(action) ? "pending_deposit" : after[action],
        );
        if (action.endsWith("replace"))
          await db.expect(
            `select count(*)=1 and bool_and(token_hash=${h(70)}) from lookup_private.sessions where revoked_at is null`,
          );
        if (action === "move")
          await db.expect(
            `select (${listing(b)}#>>'{upcoming,0,startsAt}')::timestamptz=${db.time("14:00")}`,
          );
      }));
  }
}
test("FIND-16 F · 목록의 샵 잠금 대기 중 세션 만료", () =>
  run(async (db) => {
    const b = await booking(db);
    await approve(db, b);
    assert.equal(await db.execute({ sql: await verify(db, b) }), "verified");
    const [owner, reader] = await db.connect(["postgres", "service_role"]);
    await owner.query(lockShop(b.shop));
    await db.query(
      "update lookup_private.sessions set issued_at=now()-interval '1799 seconds',expires_at=now()+interval '1 second'",
    );
    reader.start(status(listing(b)));
    await db.blocked(owner, [reader]);
    await db.expect("select clock_timestamp()<expires_at from lookup_private.sessions");
    await delay(1050);
    await owner.query("commit");
    assert.equal(await reader.finish(), "expired");
  }));

for (const action of ["cancel", "report"]) {
  for (const competing of ["logout", "replace", "link", "expiry"]) {
    for (const actionFirst of competing === "expiry" ? [false] : [true, false]) {
      test(`FIND-16/57/61 G · ${action} / ${competing} · 행동 선행 ${actionFirst}`, () =>
        run(async (db) => {
          const b = await booking(db, false, 0, true);
          await approve(db, b);
          assert.equal(await db.execute({ sql: await verify(db, b) }), "verified");
          const id = await db.query("select id from public.bookings");
          const act = { sql: status(`public.lookup_action(${sessionArgs(b)},${h(62)},'${id}','${action}')`) };
          if (competing === "expiry") {
            const [owner, actor] = await db.connect(["postgres", "service_role"]);
            await owner.query(lockShop(b.shop));
            await db.query(
              "update lookup_private.sessions set issued_at=now()-interval '1799 seconds',expires_at=now()+interval '1 second'",
            );
            actor.start(act.sql);
            await db.blocked(owner, [actor]);
            await db.expect("select clock_timestamp()<expires_at from lookup_private.sessions");
            await delay(1050);
            await owner.query("commit");
            assert.equal(await actor.finish(), "expired");
          } else {
            let rival;
            if (competing === "replace") {
              const other = await booking(db, true);
              await approve(db, other);
              rival = { sql: await verify(db, other, 70), expect: "verified" };
            } else if (competing === "link") {
              rival =
                action === "cancel"
                  ? { sql: `select public.customer_cancel('${b.token}')->>'status'`, expect: "cancelled" }
                  : {
                      sql: `select public.r5_confirmation('${b.token}',true)->>'depositStatus'`,
                      expect: "reported",
                    };
            } else rival = { sql: logout(b), expect: "t" };
            const result = await db.ordered(...(actionFirst ? [act, rival] : [rival, act]));
            assert.equal(result[actionFirst ? 1 : 0], rival.expect);
            assert.equal(
              result[actionFirst ? 0 : 1],
              actionFirst || competing === "link" ? "detail" : "expired",
            );
          }
          const applied = actionFirst || competing === "link";
          await db.expect(
            `select count(*)=${applied ? 1 : 0} from public.booking_events where booking_id='${id}' and event_type='${action === "cancel" ? "cancelled" : "deposit_reported"}'`,
          );
          await db.expect(
            `select count(*)=${applied && action === "cancel" ? 0 : 3} from public.occupied_slots where booking_id='${id}'`,
          );
          await db.expect(
            `select status='${applied && action === "cancel" ? "cancelled" : "pending_deposit"}' and deposit_status='${applied && action === "report" ? "reported" : "awaiting_transfer"}' from public.bookings where id='${id}'`,
          );
        }));
    }
  }
}
