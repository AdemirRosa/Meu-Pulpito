-- MEU PÚLPITO: preços iniciais aprovados para lançamento.
-- Os valores continuam editáveis pelo painel administrativo.
-- Aplicar no Supabase de TESTES.

begin;

update public.commercial_settings
set monthly_price = 29.90,
    annual_price = 299.00,
    lifetime_price = 799.00,
    updated_at = now()
where id = true;

commit;
