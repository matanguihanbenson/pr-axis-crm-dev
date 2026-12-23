import "server-only";

import mjml2html from "mjml";
import {
  buildEmailTemplate,
  type EmailBusinessFacts,
  type EmailCustomerSample,
  type EmailTemplateBuildOptions,
  type EmailTemplateDraft,
} from "@/lib/email-templates";

export type RenderedEmailTemplate = {
  subject: string;
  text: string;
  html: string;
};

export async function renderEmailTemplate(
  template: EmailTemplateDraft,
  business: EmailBusinessFacts,
  customer?: EmailCustomerSample,
  extraValues: Record<string, string> = {},
  options: EmailTemplateBuildOptions = {},
): Promise<RenderedEmailTemplate> {
  const built = buildEmailTemplate(template, business, customer, extraValues, options);
  const rendered = await mjml2html(built.mjml, { validationLevel: "soft", minify: false });
  if (rendered.errors.length > 0) {
    throw new Error(rendered.errors.map((error) => error.message).join(" "));
  }
  return { subject: built.subject, text: built.text, html: rendered.html };
}
