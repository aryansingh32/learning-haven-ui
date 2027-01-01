-- Idempotent migration fixing live UI/CMS/settings issues identified during UI audit:
-- 1. Remove broken /apprenticeship item from site_shell navigation bar CMS
-- 2. Align referrals CMS description with Pro-plan wallet credit reward flow
-- 3. Fix catalog_layout stale/broken Unsplash image URL, self-linking /courses buttons,
--    and provide partner names alongside logos for PartnerMarquee
-- 4. Replace retired /visualizer quick action in app_quick_actions with /routes/backend
-- 5. Replace 403 pngtree thumbnail URL on build-calculator-cli challenge

UPDATE public.cms_pages
SET
  content_json = jsonb_set(
    jsonb_set(
      content_json,
      '{careerNav}',
      COALESCE(
        (
          SELECT jsonb_agg(item)
          FROM jsonb_array_elements(COALESCE(content_json->'careerNav', '[]'::jsonb)) AS item
          WHERE COALESCE(item->>'to', '') NOT IN ('/apprenticeship', '/apprenticeships')
        ),
        '[]'::jsonb
      ),
      true
    ),
    '{primaryNav}',
    COALESCE(
      (
        SELECT jsonb_agg(item)
        FROM jsonb_array_elements(COALESCE(content_json->'primaryNav', '[]'::jsonb)) AS item
        WHERE COALESCE(item->>'to', '') NOT IN ('/apprenticeship', '/apprenticeships')
      ),
      '[]'::jsonb
    ),
    true
  ),
  updated_at = NOW()
WHERE page_key = 'site_shell';

UPDATE public.cms_pages
SET
  content_json = jsonb_set(
    content_json,
    '{pageDescription}',
    to_jsonb('Share your referral link with classmates. Rewards credit to your wallet once they verify their account and pick a qualifying plan.'::text),
    true
  ),
  updated_at = NOW()
WHERE page_key = 'referrals'
  AND content_json->>'pageDescription' = 'Share your referral link with classmates. Rewards credit to your wallet once they verify their account.';

UPDATE public.system_settings
SET
  value = (
    WITH updated_slides AS (
      SELECT jsonb_agg(
        CASE
          WHEN elem->>'id' = 'slide1' AND elem->>'buttonLink' = '/courses' THEN
            elem
              || '{"buttonLink":"/routes/backend"}'::jsonb
              || CASE WHEN elem->>'stat' = '42 courses in path' THEN '{"stat":"Guided backend path + live labs"}'::jsonb ELSE '{}'::jsonb END
              || CASE WHEN elem->>'subtitle' = 'Java • Spring Boot • DSA • Real Projects' THEN '{"subtitle":"HTTP Contracts • PostgreSQL • Concurrency • Crash Recovery","tags":["HTTP","PostgreSQL","Idempotency","Concurrency"]}'::jsonb ELSE '{}'::jsonb END
          WHEN elem->>'id' = 'slide2' THEN
            elem
              || CASE WHEN elem->>'image' LIKE '%photo-1531482615710-2aabfdbf163e%' THEN '{"image":"https://images.unsplash.com/photo-1555066931-4365d14bab8c?q=80&w=700&auto=format&fit=crop"}'::jsonb ELSE '{}'::jsonb END
              || CASE WHEN elem->>'buttonLink' = '/courses' THEN '{"buttonLink":"/topics"}'::jsonb ELSE '{}'::jsonb END
          ELSE elem
        END
      ) AS slides
      FROM jsonb_array_elements(COALESCE(value->'sliderBanners', '[]'::jsonb)) AS elem
    ),
    updated_careers AS (
      SELECT jsonb_agg(
        CASE
          WHEN c->>'id' = 'car2' AND NOT (c ? 'link') THEN c || '{"link":"/routes/backend"}'::jsonb
          ELSE c
        END
      ) AS items
      FROM jsonb_array_elements(COALESCE(value#>'{sections,careers,items}', '[]'::jsonb)) AS c
    )
    SELECT jsonb_set(
      jsonb_set(
        CASE
          WHEN (value#>'{sections,universities}') IS NOT NULL
           AND NOT ((value#>'{sections,universities}') ? 'names')
          THEN jsonb_set(
            value,
            '{sections,universities,names}',
            '["Google","IBM","Microsoft"]'::jsonb,
            true
          )
          ELSE value
        END,
        '{sliderBanners}',
        COALESCE((SELECT slides FROM updated_slides), value->'sliderBanners', '[]'::jsonb),
        true
      ),
      '{sections,careers,items}',
      COALESCE((SELECT items FROM updated_careers), value#>'{sections,careers,items}', '[]'::jsonb),
      true
    )
  ),
  updated_at = NOW()
WHERE key = 'catalog_layout'
  AND jsonb_typeof(value) = 'object';

UPDATE public.system_settings
SET
  value = COALESCE(
    (
      SELECT jsonb_agg(
        CASE
          WHEN elem->>'to' = '/visualizer' THEN
            '{"to":"/routes/backend","desc":"Guided backend path","icon":"Compass","label":"Backend Route"}'::jsonb
          ELSE elem
        END
      )
      FROM jsonb_array_elements(value) AS elem
    ),
    value
  ),
  updated_at = NOW()
WHERE key = 'app_quick_actions'
  AND jsonb_typeof(value) = 'array'
  AND EXISTS (
    SELECT 1 FROM jsonb_array_elements(value) AS elem WHERE elem->>'to' = '/visualizer'
  );

UPDATE public.apprenticeship_programs
SET
  thumbnail_url = 'https://images.unsplash.com/photo-1517694712202-14dd9538aa97?q=80&w=700&auto=format&fit=crop',
  updated_at = NOW()
WHERE slug = 'build-calculator-cli'
  AND thumbnail_url LIKE '%pngtree.com%';
