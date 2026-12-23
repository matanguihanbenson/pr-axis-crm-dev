-- Whole-email design settings on each saved template. The defaults match the
-- old fixed render exactly, so templates nobody changes send the same email.

alter table public.email_templates
  add column if not exists page_background text not null default '#F4F5F6';
alter table public.email_templates
  add column if not exists content_background text not null default '#FFFFFF';
alter table public.email_templates
  add column if not exists text_color text not null default '#17191D';
alter table public.email_templates
  add column if not exists width text not null default 'narrow';

alter table public.email_templates
  drop constraint if exists email_templates_page_background_check;
alter table public.email_templates
  add constraint email_templates_page_background_check
  check (page_background ~ '^#[0-9a-fA-F]{6}$');

alter table public.email_templates
  drop constraint if exists email_templates_content_background_check;
alter table public.email_templates
  add constraint email_templates_content_background_check
  check (content_background ~ '^#[0-9a-fA-F]{6}$');

alter table public.email_templates
  drop constraint if exists email_templates_text_color_check;
alter table public.email_templates
  add constraint email_templates_text_color_check
  check (text_color ~ '^#[0-9a-fA-F]{6}$');

alter table public.email_templates
  drop constraint if exists email_templates_width_check;
alter table public.email_templates
  add constraint email_templates_width_check
  check (width in ('narrow', 'wide'));

alter table public.email_templates
  drop constraint if exists email_templates_font_check;
alter table public.email_templates
  add constraint email_templates_font_check
  check (font in ('sans', 'serif', 'mono', 'rounded'));

notify pgrst, 'reload schema';
