-- Food tab now lists real NIBIRU 2026 brands (KFC, Taco Bell, Splendid Chicken,
-- LaProvincia, Takis). Their menus do not fit the old 'chinezesc' / 'vegan'
-- cuisines, so the cuisine filter becomes pui | mexican | traditional | snacks | general.

update public.food_vendors
  set cuisine = 'general'
  where cuisine not in ('pui', 'mexican', 'traditional', 'snacks', 'general');

alter table public.food_vendors
  drop constraint if exists food_vendors_cuisine_check;

alter table public.food_vendors
  add constraint food_vendors_cuisine_check
  check (cuisine in ('pui', 'mexican', 'traditional', 'snacks', 'general'));
