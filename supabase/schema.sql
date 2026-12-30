-- MAX COMPUTER — Supabase PostgreSQL Schema & Row Level Security
-- Run this once in your Supabase Dashboard -> SQL Editor.
-- After running, create your admin account under Authentication -> Users,
-- then run the INSERT into public.admin_users shown at the bottom of this file.

-- 1. Admin allowlist (links Supabase Auth users to admin access)
create table if not exists public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text unique not null,
  created_at timestamptz not null default now()
);

alter table public.admin_users enable row level security;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.admin_users au
    where au.user_id = auth.uid()
  );
$$;

drop policy if exists "Admins can read admin_users" on public.admin_users;
create policy "Admins can read admin_users"
  on public.admin_users for select
  to authenticated
  using (user_id = auth.uid() or public.is_admin());

-- 2. Keep-alive table for scheduled GitHub Actions ping
create table if not exists public.keep_alive (
  id bigint primary key default 1,
  pinged_at timestamptz not null default now()
);

insert into public.keep_alive (id) values (1) on conflict (id) do nothing;

alter table public.keep_alive enable row level security;

drop policy if exists "Allow public keep_alive read" on public.keep_alive;
create policy "Allow public keep_alive read"
  on public.keep_alive for select
  to anon, authenticated
  using (true);

-- 3. Products (admin-only base table protects wholesale purchase_price)
create table if not exists public.products (
  id text primary key,
  brand text not null default '',
  model text not null default '',
  processor text not null default '',
  ram text not null default '',
  storage text not null default '',
  graphics text not null default '',
  display text not null default '',
  os text not null default '',
  condition text not null default 'Used' check (condition in ('New', 'Used')),
  warranty text not null default '',
  hsn_code text not null default '8471',
  purchase_price numeric(12, 2) not null default 0 check (purchase_price >= 0),
  selling_price numeric(12, 2) not null default 0 check (selling_price >= 0),
  stock integer not null default 0 check (stock >= 0),
  featured boolean not null default false,
  description text not null default '',
  video_url text,
  stock_only boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.products enable row level security;

drop policy if exists "Admins manage products" on public.products;
create policy "Admins manage products"
  on public.products for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Public storefront view (omits wholesale purchase_price and stock-only items)
create or replace view public.storefront_products as
  select
    id,
    brand,
    model,
    processor,
    ram,
    storage,
    graphics,
    display,
    os,
    condition,
    warranty,
    selling_price,
    stock,
    featured,
    description,
    video_url,
    created_at,
    updated_at
  from public.products
  where stock_only = false;

grant select on public.storefront_products to anon, authenticated;

-- 4. Product Media metadata (store files in Supabase Storage bucket "product-media")
create table if not exists public.product_media (
  id text primary key,
  product_id text not null references public.products(id) on delete cascade,
  kind text not null check (kind in ('image', 'video')),
  name text not null,
  mime_type text not null,
  size bigint not null default 0,
  width integer,
  height integer,
  storage_path text not null,
  thumb_path text,
  created_at timestamptz not null default now()
);

create index if not exists idx_product_media_product_id on public.product_media(product_id);

alter table public.product_media enable row level security;

drop policy if exists "Public reads showcase media" on public.product_media;
create policy "Public reads showcase media"
  on public.product_media for select
  to anon, authenticated
  using (
    public.is_admin()
    or exists (
      select 1 from public.products p
      where p.id = product_id and p.stock_only = false
    )
  );

drop policy if exists "Admins manage product media" on public.product_media;
create policy "Admins manage product media"
  on public.product_media for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- 5. Customers (admin only)
create table if not exists public.customers (
  id text primary key,
  name text not null,
  phone text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_customers_phone on public.customers(phone);

alter table public.customers enable row level security;

drop policy if exists "Admins manage customers" on public.customers;
create policy "Admins manage customers"
  on public.customers for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- 6. Suppliers (admin only)
create table if not exists public.suppliers (
  id text primary key,
  name text not null,
  phone text not null,
  address text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.suppliers enable row level security;

drop policy if exists "Admins manage suppliers" on public.suppliers;
create policy "Admins manage suppliers"
  on public.suppliers for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- 7. Purchases (admin only)
create table if not exists public.purchases (
  id text primary key,
  invoice_number text unique not null,
  supplier_id text not null references public.suppliers(id),
  supplier_name text not null,
  supplier_contact text not null default '',
  product_id text not null references public.products(id),
  product_name text not null,
  product_snapshot text not null default '',
  qty integer not null check (qty > 0),
  unit_price numeric(12, 2) not null default 0 check (unit_price >= 0),
  total_amount numeric(12, 2) not null default 0 check (total_amount >= 0),
  payment_status text not null check (payment_status in ('Paid', 'Partial', 'Pending')),
  amount_paid numeric(12, 2) not null default 0 check (amount_paid >= 0),
  payment_method text not null check (payment_method in ('UPI', 'Cash', 'Card', 'Bank Transfer')),
  purchase_date date not null default current_date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_purchases_date on public.purchases(purchase_date desc);

alter table public.purchases enable row level security;

drop policy if exists "Admins manage purchases" on public.purchases;
create policy "Admins manage purchases"
  on public.purchases for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- 8. Sales (admin only)
create table if not exists public.sales (
  id text primary key,
  invoice_id text not null,
  invoice_number text unique not null,
  customer_id text not null references public.customers(id),
  customer_name text not null,
  customer_phone text not null,
  sale_date date not null default current_date,
  items jsonb not null default '[]'::jsonb,
  grand_total numeric(12, 2) not null default 0 check (grand_total >= 0),
  cogs_total numeric(12, 2) not null default 0 check (cogs_total >= 0),
  payment_method text not null check (payment_method in ('UPI', 'Cash', 'Card', 'Bank Transfer')),
  payment_status text not null check (payment_status in ('Paid', 'Partial', 'Pending')),
  amount_received numeric(12, 2) not null default 0 check (amount_received >= 0),
  balance_due numeric(12, 2) not null default 0 check (balance_due >= 0),
  created_at timestamptz not null default now()
);

create index if not exists idx_sales_date on public.sales(sale_date desc);

alter table public.sales enable row level security;

drop policy if exists "Admins manage sales" on public.sales;
create policy "Admins manage sales"
  on public.sales for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- 9. Invoices (admin only)
create table if not exists public.invoices (
  id text primary key,
  sale_id text not null references public.sales(id) on delete cascade,
  invoice_number text unique not null,
  invoice_date date not null default current_date,
  customer_id text not null references public.customers(id),
  customer_name text not null,
  customer_phone text not null,
  items jsonb not null default '[]'::jsonb,
  grand_total numeric(12, 2) not null default 0 check (grand_total >= 0),
  payment_method text not null check (payment_method in ('UPI', 'Cash', 'Card', 'Bank Transfer')),
  payment_status text not null check (payment_status in ('Paid', 'Partial', 'Pending')),
  amount_paid numeric(12, 2) not null default 0 check (amount_paid >= 0),
  balance_due numeric(12, 2) not null default 0 check (balance_due >= 0),
  store_address_snapshot text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_invoices_date on public.invoices(invoice_date desc);

alter table public.invoices enable row level security;

drop policy if exists "Admins manage invoices" on public.invoices;
create policy "Admins manage invoices"
  on public.invoices for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- 10. Stock Movements (admin only)
create table if not exists public.stock_movements (
  id text primary key,
  product_id text not null,
  product_name text not null,
  type text not null check (type in ('in', 'out')),
  qty integer not null check (qty > 0),
  reason text not null default '',
  ref_number text not null default '',
  date date not null default current_date,
  created_at timestamptz not null default now()
);

create index if not exists idx_stock_movements_created_at on public.stock_movements(created_at desc);

alter table public.stock_movements enable row level security;

drop policy if exists "Admins manage stock_movements" on public.stock_movements;
create policy "Admins manage stock_movements"
  on public.stock_movements for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- 11. Payments (admin only)
create table if not exists public.payments (
  id text primary key,
  entity_type text not null check (entity_type in ('supplier', 'customer')),
  entity_id text not null,
  purchase_id text,
  sale_id text,
  invoice_number text not null default '',
  amount numeric(12, 2) not null check (amount > 0),
  method text not null check (method in ('UPI', 'Cash', 'Card', 'Bank Transfer')),
  date date not null default current_date,
  note text not null default '',
  created_at timestamptz not null default now()
);

alter table public.payments enable row level security;

drop policy if exists "Admins manage payments" on public.payments;
create policy "Admins manage payments"
  on public.payments for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- 12. Expenses (admin only)
create table if not exists public.expenses (
  id text primary key,
  category text not null,
  amount numeric(12, 2) not null check (amount > 0),
  date date not null default current_date,
  note text not null default '',
  created_at timestamptz not null default now()
);

alter table public.expenses enable row level security;

drop policy if exists "Admins manage expenses" on public.expenses;
create policy "Admins manage expenses"
  on public.expenses for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- 13. Repairing Jobs (admin only)
create table if not exists public.repairs (
  id text primary key,
  job_number text not null,
  customer_name text not null default '',
  customer_phone text not null default '',
  device_brand text not null default '',
  device_model text not null default '',
  serial_number text not null default '',
  issue text not null default '',
  diagnosis text not null default '',
  status text not null default 'Received' check (status in ('Received', 'Diagnosing', 'Waiting Parts', 'Completed', 'Delivered')),
  estimated_cost numeric(12, 2) not null default 0 check (estimated_cost >= 0),
  final_cost numeric(12, 2) not null default 0 check (final_cost >= 0),
  advance_paid numeric(12, 2) not null default 0 check (advance_paid >= 0),
  payment_status text not null default 'Pending' check (payment_status in ('Paid', 'Partial', 'Pending')),
  received_date date not null default current_date,
  expected_date date,
  delivered_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_repairs_status on public.repairs(status);
create index if not exists idx_repairs_received_date on public.repairs(received_date desc);

alter table public.repairs enable row level security;

drop policy if exists "Admins manage repairs" on public.repairs;
create policy "Admins manage repairs"
  on public.repairs for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- 14. Store Settings (public can read storeAddress & storeHours only; no adminPin stored here)
create table if not exists public.settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.settings enable row level security;

drop policy if exists "Public reads public store settings" on public.settings;
create policy "Public reads public store settings"
  on public.settings for select
  to anon, authenticated
  using (key in ('storeAddress', 'storeHours') or public.is_admin());

drop policy if exists "Admins manage settings" on public.settings;
create policy "Admins manage settings"
  on public.settings for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- 15. Supabase Storage buckets, upload limits & RLS policies
-- Public showcase bucket (only storefront laptop photos/videos; 50 MB limit & media-only MIME types)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'product-media',
  'product-media',
  true,
  52428800,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm', 'video/ogg', 'video/quicktime']
)
on conflict (id) do update set
  public = true,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Private stock-only bucket (admin-only signed URLs; no public read access)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'stock-media',
  'stock-media',
  false,
  52428800,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm', 'video/ogg', 'video/quicktime']
)
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Policies for public "product-media" bucket
drop policy if exists "Public reads product-media" on storage.objects;
create policy "Public reads product-media"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'product-media');

drop policy if exists "Admins upload product-media" on storage.objects;
create policy "Admins upload product-media"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'product-media' and public.is_admin());

drop policy if exists "Admins update product-media" on storage.objects;
create policy "Admins update product-media"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'product-media' and public.is_admin())
  with check (bucket_id = 'product-media' and public.is_admin());

drop policy if exists "Admins delete product-media" on storage.objects;
create policy "Admins delete product-media"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'product-media' and public.is_admin());

-- Policies for private "stock-media" bucket (admins only — no anonymous read)
drop policy if exists "Admins read stock-media" on storage.objects;
create policy "Admins read stock-media"
  on storage.objects for select
  to authenticated
  using (bucket_id = 'stock-media' and public.is_admin());

drop policy if exists "Admins upload stock-media" on storage.objects;
create policy "Admins upload stock-media"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'stock-media' and public.is_admin());

drop policy if exists "Admins update stock-media" on storage.objects;
create policy "Admins update stock-media"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'stock-media' and public.is_admin())
  with check (bucket_id = 'stock-media' and public.is_admin());

drop policy if exists "Admins delete stock-media" on storage.objects;
create policy "Admins delete stock-media"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'stock-media' and public.is_admin());

-- After creating your user in Supabase Dashboard -> Authentication -> Users,
-- uncomment and run this with your real email address:
--
-- insert into public.admin_users (user_id, email)
-- select id, email from auth.users where email = 'your-admin-email@example.com'
-- on conflict (user_id) do nothing;
