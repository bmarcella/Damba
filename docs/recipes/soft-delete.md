# Recipe — Soft delete

Soft delete keeps the row in the database, sets a `deletedAt` timestamp, and
hides it from default queries. Restore brings it back. Damba ships
`DSoftDelete` / `DRestore` helpers on `DambaRepository` — they're thin wrappers
over TypeORM's primitives but they integrate with the rest of the toolkit.

---

## 1. Opt the entity into soft delete

```ts
// entities/Post.ts
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  DeleteDateColumn,
} from "typeorm";

@Entity()
export class Post {
  @PrimaryGeneratedColumn("uuid") id!: string;
  @Column() title!: string;
  @Column() authorId!: string;

  @DeleteDateColumn({ type: "timestamptz" })
  deletedAt?: Date | null;
}
```

The `@DeleteDateColumn` decorator is what enables soft delete — without it
`DSoftDelete` will throw at runtime.

---

## 2. Swap hard delete for soft delete in the service

```ts
import type { BehaviorOf, DambaApi } from "damba-framework";
import { Post } from "@Database/entities/Post";

const deletePost: BehaviorOf = (api?: DambaApi) => async (e) => {
  const id = e.in.params.id;
  await api!.DRepository().DSoftDelete(Post, { id });
  return e.out.status(204).send();
};

const restorePost: BehaviorOf = (api?: DambaApi) => async (e) => {
  const id = e.in.params.id;
  await api!.DRepository().DRestore(Post, { id });
  return e.out.json({ ok: true });
};

createDambaService({
  service: {
    name: "post",
    entity: Post,
    // Disable the auto-CRUD hard delete so /damba/delete/:id can't bypass soft delete
    config: {
      id_name: "id",
      crud_path: "/v1",
      crud: { delete: { active: false, before: [], after: [] } },
    },
  },
  behaviors: {
    "DELETE@/posts/:id":         { method: "DELETE", behavior: deletePost },
    "POST@/posts/:id/restore":   { method: "POST",   behavior: restorePost },
  },
});
```

---

## 3. Read queries automatically skip deleted rows

`api.DFindOne` / `api.DFindAll` / `DGetPage` use TypeORM's default `Repository`
which honors `@DeleteDateColumn` — soft-deleted rows are invisible without
extra effort.

To explicitly include them (e.g. an admin "Trash" view):

```ts
const repo = api!.DRepository().getRepository(Post);

const includingDeleted = await repo.find({ withDeleted: true });
const onlyDeleted      = await repo
  .createQueryBuilder("p")
  .withDeleted()
  .where("p.deletedAt IS NOT NULL")
  .getMany();
```

---

## Common pitfalls

- **Forgetting `@DeleteDateColumn` on the entity.** `DSoftDelete` throws —
  with no soft-delete column, TypeORM doesn't know how to mark the row.
- **Letting the auto-CRUD `delete` action stay active.** It calls
  `DRepository.DDelete`, which is a hard delete and bypasses your soft logic.
  Disable it in `config.crud.delete.active`.
- **Cascading soft delete.** TypeORM does not cascade soft-delete by default.
  If you want `softDelete(Post)` to also soft-delete child rows, add
  `{ onDelete: "CASCADE" }` to the relation **and** wire a `before` hook on
  the CRUD path that soft-deletes children explicitly.
- **Uniqueness collisions on restore.** A unique constraint on `email` (say)
  blocks restoring a soft-deleted row if another row reused that email. Add
  the unique constraint as `WHERE deletedAt IS NULL` (Postgres partial index)
  to avoid this.

---

## See also

- `dao/README.md` — `DSoftDelete`, `DRestore`, `getRepository` for raw access
- TypeORM docs — `@DeleteDateColumn`, `softDelete`, `restore`, `withDeleted()`
