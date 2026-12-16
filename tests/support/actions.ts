// 서버 액션 테스트 공용 도구. 경계(헤더·인증·Supabase RPC)만 대체하고 액션 본문은 그대로 실행한다.
export class Redirected extends Error {
  constructor(readonly path: string) {
    super(`redirect:${path}`);
  }
}

export function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

export const ids = {
  shop: "123e4567-e89b-12d3-a456-426614174000",
  service: "223e4567-e89b-12d3-a456-426614174000",
  request: "323e4567-e89b-12d3-a456-426614174000",
  booking: "423e4567-e89b-12d3-a456-426614174000",
  block: "523e4567-e89b-12d3-a456-426614174000",
};

/** 액션을 실행해 상태 객체 또는 redirect 경로를 돌려준다. */
export async function run<T>(action: () => Promise<T>): Promise<{ state: T } | { redirect: string }> {
  try {
    return { state: await action() };
  } catch (error) {
    if (error instanceof Redirected) return { redirect: error.path };
    throw error;
  }
}
