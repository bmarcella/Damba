# Recipe — Pagination

Use `DambaRepository.DGetPage` for declarative pagination (entity + options
in, `{ items, total, page, totalPages }` out). For more dynamic queries
(joins, ordering on relations, computed columns), use `QBGetPage` against a
`SelectQueryBuilder`.

---

## `DGetPage` (recommended default)

```ts
import { z } from "zod";
import { Post } from "@Database/entities/Post";
import type { BehaviorOf, DambaApi } from "damba-framework";

const PageQuery = z.object({
  page:    z.coerce.number().int().positive().default(1),
  limit:   z.coerce.number().int().min(1).max(100).default(20),
  authorId: z.string().uuid().optional(),
});

const listPosts: BehaviorOf = (api?: DambaApi) => async (e) => {
  const { page, limit, authorId } = e.in.query as z.infer<typeof PageQuery>;

  const result = await api!.DRepository().DGetPage(Post, {
    where: authorId ? { authorId } : undefined,
    order: { createdAt: "DESC" },
    relations: ["author"],
    page,
    limit,
  });

  return e.out.json(result);
  // { items: [...], total: 137, page: 1, totalPages: 7 }
};

export default createDambaService({
  service: { name: "post", entity: Post },
  behaviors: {
    "GET@/posts": {
      method: "GET",
      behavior: listPosts,
      config: { validators: { query: PageQuery } },
    },
  },
});
```

`page` and `limit` accept defaults — passing `{}` returns page 1 with 20
items. Total count comes free from TypeORM's `findAndCount`.

---

## `QBGetPage` (for joins and computed columns)

When the query involves a `QueryBuilder` (joins, aggregations, custom WHERE
strings), pagination + total are computed by `QBGetPage`:

```ts
const result = await api!.DRepository().QBGetPage(Post, "p", {
  select: ["p.id", "p.title", "a.name"],
  where:  { value: "p.publishedAt IS NOT NULL", data: {} },
  order:  { column: "p.publishedAt", direction: "DESC" },
  page,
  limit,
});
```

Both helpers return the same shape, so frontend code reading
`{ items, total, page, totalPages }` works against either.

---

## Common pitfalls

- **`page` is 1-based.** Page 0 is empty — coerce explicitly with Zod or your
  validator of choice.
- **Don't paginate `findAll` then filter in memory.** `DGetPage` pushes the
  `skip/take` into SQL — that's the whole point. Filter via `where`/`relations`.
- **Bounded `limit`.** Cap your `limit` (the example above uses `max(100)`)
  to prevent accidental `?limit=99999` floods.
- **Reading `total` for the next call.** It comes from `findAndCount` which
  is two queries under the hood. If you're paginating a multi-million-row
  table with heavy `where`, prefer cursor pagination (write your own
  `QueryBuilder` flow rather than the helper).

---

## See also

- `dao/README.md` — `DGetPage` / `QBGetPage` API reference
- [Multi-tenant queries](./multi-tenant.md) — apply tenant scoping to paginated
  reads
