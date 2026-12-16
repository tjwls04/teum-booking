import { createECDH, randomBytes } from "node:crypto";
import { generateVAPIDKeys } from "web-push";

// 테스트 실행마다 새로 만드는 가짜 키. 실제 VAPID·구독 정보는 사용하지 않는다.
export function syntheticVapid() {
  // web-push는 개인키의 선행 0까지 복원해 32바이트로 인코딩한다.
  return { ...generateVAPIDKeys(), subject: "mailto:ops@example.com" };
}

export function syntheticSubscription() {
  const curve = createECDH("prime256v1");
  curve.generateKeys();
  return {
    p256dh: curve.getPublicKey().toString("base64url"),
    auth: randomBytes(16).toString("base64url"),
  };
}
