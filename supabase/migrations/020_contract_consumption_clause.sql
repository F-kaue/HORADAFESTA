-- Garante a cláusula 5.3 (quantidade consumida inferior) nos modelos padrão
-- e nos contratos personalizados que ainda não a tenham.

UPDATE public.contract_templates
SET
  body = replace(
    body,
    '5.2. Será permitido apenas acréscimo de itens, mediante disponibilidade e ajuste de valores.',
    E'5.2. Será permitido apenas acréscimo de itens, mediante disponibilidade e ajuste de valores.\n\n5.3. Caso a quantidade consumida seja inferior à quantidade contratada, a CONTRATADA entregará a diferença ao CONTRATANTE.'
  ),
  updated_at = now()
WHERE body ILIKE '%5.2. Será permitido apenas acréscimo%'
  AND body NOT ILIKE '%quantidade consumida seja inferior%';

UPDATE public.contracts
SET
  body_override = replace(
    body_override,
    '5.2. Será permitido apenas acréscimo de itens, mediante disponibilidade e ajuste de valores.',
    E'5.2. Será permitido apenas acréscimo de itens, mediante disponibilidade e ajuste de valores.\n\n5.3. Caso a quantidade consumida seja inferior à quantidade contratada, a CONTRATADA entregará a diferença ao CONTRATANTE.'
  ),
  updated_at = now()
WHERE body_override IS NOT NULL
  AND body_override ILIKE '%5.2. Será permitido apenas acréscimo%'
  AND body_override NOT ILIKE '%quantidade consumida seja inferior%';
