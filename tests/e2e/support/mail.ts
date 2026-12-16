import { expect } from "@playwright/test";
import { mailUrl } from "./tenant";

type Summary = { ID: string; To: { Address: string }[]; Subject: string };

async function messagesTo(email: string) {
  const response = await fetch(`${mailUrl}/api/v1/messages`);
  if (!response.ok) throw new Error("로컬 메일함을 읽을 수 없습니다.");
  const list = (await response.json()) as { messages?: Summary[] };
  return (list.messages ?? []).filter((message) => message.To.some((to) => to.Address.toLowerCase() === email));
}

/** 로컬 메일함(Mailpit)에 이 주소로 온 메일이 나타날 때까지 기다린 뒤 HTML 본문을 돌려준다. */
export async function waitForMail(email: string) {
  let found: Summary | undefined;
  await expect.poll(async () => (found = (await messagesTo(email))[0]), { message: `${email} 메일 도착` }).toBeTruthy();
  const response = await fetch(`${mailUrl}/api/v1/message/${found?.ID}`);
  return (await response.json()) as { HTML: string; Subject: string };
}

/** 이 테스트가 만든 주소의 메일만 지운다. */
export async function deleteMailTo(email: string) {
  const ids = (await messagesTo(email)).map((message) => message.ID);
  if (!ids.length) return;
  await fetch(`${mailUrl}/api/v1/messages`, {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ IDs: ids }),
  });
}

/**
 * 로컬 Supabase의 기본 메일 템플릿은 GoTrue 확인 주소(…/verify?token=<해시>&type=signup)를 보낸다.
 * 앱은 R3 문서의 템플릿(/auth/email-link#type=email&token_hash=<해시>)을 전제로 하므로,
 * 메일의 해시를 그 형식으로 옮긴다. 호스팅 프로젝트의 템플릿 설정 자체는 이 테스트가 확인하지 않는다.
 */
export function appLinkFromMail(html: string) {
  const token = /verify\?token=([^&"']+)/.exec(html)?.[1];
  if (!token) throw new Error("메일에서 확인 토큰을 찾지 못했습니다.");
  return `/auth/email-link#type=email&token_hash=${token}`;
}
