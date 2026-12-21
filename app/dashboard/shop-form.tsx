import { saveShop } from "./actions";
import { Field, SettingsForm } from "./settings-form";

export function ShopForm({ shop, saved }: {
  shop?: { id: string; policy_revision: number; name: string; slug: string };
  saved?: boolean;
}) {
  return (
    <SettingsForm key={shop?.policy_revision ?? 0} action={saveShop} submitLabel={shop ? "샵 정보 저장" : "샵 등록하기"}
      saved={saved} errorDetail={shop && (
        <p className="mt-2 text-sm text-muted">마지막 저장 정보 · {shop.name} · {shop.slug}</p>
      )}>
      <input type="hidden" name="shop" value={shop?.id ?? ""} />
      <input type="hidden" name="revision" value={shop?.policy_revision ?? ""} />
      <Field name="name" label="샵 이름" initial={shop?.name} maxLength={80} required />
      <Field name="slug" label="예약 링크 주소" initial={shop?.slug} minLength={3} maxLength={60}
        autoCapitalize="none" autoCorrect="off" spellCheck={false} required
        hint={shop
          ? "영문 소문자, 숫자, 하이픈(-)으로 3~60자. 주소를 바꾸면 기존 예약 링크로 새 예약을 받을 수 없어요."
          : "고객에게 보낼 예약 링크의 끝부분이에요. 영문 소문자, 숫자, 하이픈(-)으로 3~60자를 써 주세요."}
      />
    </SettingsForm>
  );
}
