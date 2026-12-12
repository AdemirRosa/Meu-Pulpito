-- Meu Púlpito: telefone obrigatório para contato administrativo.
-- Execute no Supabase > SQL Editor antes de publicar a versão que exige celular.
alter table public.access_requests
  add column if not exists phone text;

comment on column public.access_requests.phone is
  'Telefone celular/WhatsApp informado pelo usuário para contato administrativo.';
