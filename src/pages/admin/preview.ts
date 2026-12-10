// The owner's own shop inside a phone, tablet or computer frame.
import { html } from "../../render/html";
import { ta } from "../../i18n/admin";
import { devicePreview } from "../operator/manage-pages";
import { owner, adminLayout } from "./shared";

export const previewPage = owner((ctx) => {
  const l = ctx.locale;
  const body = html`<p class="a-lead">${ta(l, "a.preview.lead")}</p>${devicePreview("/", l)}`;
  return adminLayout(ctx, { title: ta(l, "a.nav.preview"), body, active: "/admin/preview" });
});
