/* eslint-disable @typescript-eslint/no-unused-vars */
/* eslint-disable @typescript-eslint/no-explicit-any */

import type {
  Repository,
  SelectQueryBuilder,
  FindOptionsWhere,
  FindManyOptions,
  FindOneOptions,
  ObjectLiteral,
} from "typeorm";

type Ctor<T> = new (...args: any[]) => T;
/** Constraint matching what TypeORM's Repository expects. */
type EntityShape = ObjectLiteral;

class ORM<T> {
  constructor(private repository: any) {}

  async save(data: T): Promise<T> {
    return this.repository.save(data);
  }

  async get(all = false, pred?: any): Promise<T[] | T | null> {
    return all ? this.repository.find(pred) : this.repository.findOne(pred);
  }

  async del(pred?: any): Promise<any> {
    return this.repository.delete(pred);
  }

  async count(pred?: any): Promise<number> {
    return pred ? this.repository.count(pred) : this.repository.count();
  }

  async update(where: any, data: T): Promise<any> {
    return this.repository.update(where, data);
  }
}

class ORMTREE<T> {
  constructor(private repository: any) {}

  async get(pred?: any): Promise<T[] | T> {
    return this.repository.findTrees(pred);
  }

  async save(data: T): Promise<T> {
    return this.repository.save(data);
  }

  async del(pred?: any): Promise<any> {
    return this.repository.delete(pred);
  }

  async count(pred?: any): Promise<number> {
    return pred ? this.repository.count(pred) : this.repository.count();
  }

  async update(where: any, data: T): Promise<any> {
    return this.repository.update(where, data);
  }
}

export class DambaRepository<DS = any> {
  private DataSource: DS;

  /**
   * @deprecated Used to be the cached singleton. Retained only because
   * downstream code may still reference it; it is no longer maintained by
   * `init()`. Prefer `app.repository` (per-app) or `DambaRepository.getOrInit(ds)`
   * (cache keyed on the DataSource instance).
   */
  public static _instance: DambaRepository<any>;

  /** WeakMap cache used by {@link getOrInit}, keyed on the DataSource identity. */
  private static cache = new WeakMap<object, DambaRepository<any>>();

  private entity?: any;

  constructor(ds: DS) {
    this.DataSource = ds;
  }

  init<E extends EntityShape>(
    T: Ctor<E>,
    tree = false,
  ): ORM<E> | ORMTREE<E> {
    const repo = this.getRepository<E>(T);
    return !tree ? new ORM<E>(repo) : new ORMTREE<E>(repo);
  }

  getRepository<E extends EntityShape>(e: Ctor<E>): Repository<E> {
    if (this.DataSource) {
      return (this.DataSource as any).getRepository(e) as Repository<E>;
    }
    throw new Error("Datasource is undefined");
  }

  public QueryBuilder<E extends EntityShape = EntityShape>(
    T: Ctor<E>,
    name?: string,
  ): SelectQueryBuilder<E> {
    return name
      ? this.getRepository<E>(T).createQueryBuilder(name)
      : this.getRepository<E>(T).createQueryBuilder();
  }

  setEntity(T: any) {
    this.entity = T; // fixed: assign instead of calling
  }

  /**
   * Constructs a fresh `DambaRepository` for the given DataSource.
   *
   * No longer caches a process-wide singleton — each call returns a new
   * instance. If you want identity-based caching (e.g. workers that may be
   * called repeatedly with the same DataSource), use {@link getOrInit} instead.
   */
  public static init<DS>(DS: DS): DambaRepository<DS> {
    return new DambaRepository<DS>(DS);
  }

  /**
   * Returns a cached `DambaRepository` for the given DataSource, creating it
   * on first call. Cache is a `WeakMap` keyed on the DataSource object identity
   * — different DataSources get different repos, and GCing the DataSource frees
   * the entry. Safe across tests and multi-instance apps.
   */
  public static getOrInit<DS extends object>(ds: DS): DambaRepository<DS> {
    let r = this.cache.get(ds) as DambaRepository<DS> | undefined;
    if (!r) {
      r = new DambaRepository<DS>(ds);
      this.cache.set(ds, r);
    }
    return r;
  }

  public DSave = async <E extends EntityShape>(
    T: Ctor<E>,
    data: Partial<E>,
    tree = false,
  ): Promise<E> => {
    const crud = this.init<E>(T, tree);
    const statement = await crud.save(data as E);
    return statement as E;
  };

  public DCount = async <E extends EntityShape>(
    T: Ctor<E>,
    preds?: FindManyOptions<E>,
  ): Promise<number> => {
    const crud = this.init<E>(T, false);
    const statement = preds ? crud.count(preds) : crud.count();
    return statement;
  };

  public DUpdate = async <E extends EntityShape>(
    T: Ctor<E>,
    where: FindOptionsWhere<E> | string | number,
    data: Partial<E>,
  ): Promise<any> => {
    const crud = this.init<E>(T, false);
    const statement = await crud.update(where as any, data as E);
    return statement;
  };

  /**
   * Generic data fetch helper for TypeORM entities.
   *
   * 🔹 Parameters:
   * @param T      — The Entity class (constructor) you want to query.
   * @param preds  — (Optional) TypeORM-style filter or "where" object.
   * @param all    — If true, returns all; else, one.
   * @param tree   — If true, uses tree repository behavior.
   */
  public DGet = async (
    T: new (...args: any[]) => any,
    predicates?: any,
    all = false,
    tree = false,
  ): Promise<any> => {
    const crud = this.init<typeof T>(T, tree);
    all = !predicates ? true : all;
    return predicates ? crud.get(all, predicates) : crud.get(all);
  };

  /**
   * Generic data fetch helper for TypeORM entities, it allows to load unique data.
   *
   * 🔹 Parameters:
   * @param T      — The Entity class (constructor) you want to query.
   * @param preds  — (Optional) TypeORM-style filter or "where" object.
   * @param tree   — If true, uses tree repository behavior.
   */

  public DGet1 = async <E extends EntityShape>(
    T: Ctor<E>,
    predicates?: any,
    tree = false,
  ): Promise<E> => {
    return this.DGet(T, predicates, false, tree);
  };

  /**
   * Generic data fetch helper for TypeORM entities, it allows to load array of data.
   * 🔹 Parameters:
   * @param T      — The Entity class (constructor) you want to query.
   * @param preds  — (Optional) TypeORM-style filter or "where" object.
   * @param tree   — If true, uses tree repository behavior.
   */
  public DGetAll = async <E extends EntityShape>(
    T: Ctor<E>,
    predicates?: any,
    tree = false,
  ): Promise<E[]> => {
    return this.DGet(T, predicates, true, tree);
  };

  public DDelete = async (
    T: new (...args: any[]) => any,
    preds?: any,
    tree = false,
  ): Promise<any> => {
    const crud = this.init<typeof T>(T, tree);
    const statement = preds ? crud.del(preds) : crud.del();
    return statement;
  };

  async QBGetAll(
    T: new (...args: any[]) => any,
    name?: string,
    select?: any[],
    where?: { value: string; data: any },
  ) {
    let QB = this.QueryBuilder(T, name);
    if (select) {
      QB = QB.select(select);
    }
    if (where) {
      QB = QB.where(where.value, where.data);
    }
    return QB.getRawMany();
  }

  async QBUpdate(
    T: new (...args: any[]) => any,
    set: any,
    where?: { value: string; data: any },
  ) {
    let QB = this.QueryBuilder(T).update().set(set);
    if (where) {
      QB = QB.where(where.value, where.data);
    }
    return QB.execute();
  }

  public getRelation(T: new (...args: any[]) => any, relation: string) {
    const repository = this.getRepository<typeof T>(T);
    return repository.metadata.relations.find(
      (r: any) => r.propertyName === relation,
    );
  }

  // ─── Existence ───────────────────────────────────────────────────────────────

  /**
   * Returns true if at least one row matches the predicate.
   */
  public DExists = async (
    T: new (...args: any[]) => any,
    where: any,
  ): Promise<boolean> => {
    return this.getRepository<typeof T>(T).exist({ where });
  };

  // ─── Bulk ────────────────────────────────────────────────────────────────────

  /**
   * Save an array of entities in a single call.
   */
  public DSaveMany = async <E extends EntityShape>(
    T: Ctor<E>,
    data: Partial<E>[],
  ): Promise<E[]> => {
    return this.getRepository<E>(T).save(data as any[]);
  };

  /**
   * Insert or update based on conflict columns.
   * @param conflictPaths — column names that determine uniqueness (e.g. ['id'] or ['email'])
   */
  public DUpsert = async (
    T: new (...args: any[]) => any,
    data: any | any[],
    conflictPaths: string[],
  ): Promise<any> => {
    return this.getRepository<typeof T>(T).upsert(data, conflictPaths);
  };

  // ─── Fetch helpers ───────────────────────────────────────────────────────────

  /**
   * Find entities by an array of primary-key values.
   */
  public DFindByIds = async <E extends EntityShape>(
    T: Ctor<E>,
    ids: any[],
  ): Promise<E[]> => {
    return this.getRepository<E>(T).findByIds(ids);
  };

  /**
   * Find one or many entities and eagerly load the given relations.
   * @param all — true → find all, false → find one
   */
  public DGetWithRelations = async <E extends EntityShape>(
    T: Ctor<E>,
    where: any,
    relations: string[],
    all = false,
  ): Promise<E | E[] | null> => {
    const repo = this.getRepository<E>(T);
    return all
      ? repo.find({ where, relations })
      : repo.findOne({ where, relations });
  };

  // ─── Pagination ──────────────────────────────────────────────────────────────

  /**
   * Paginated fetch. Returns items + total count in one query.
   * @param page  — 1-based page number
   * @param limit — rows per page
   */
  public DGetPage = async <E extends EntityShape>(
    T: Ctor<E>,
    options: {
      where?: any;
      relations?: string[];
      order?: any;
      page?: number;
      limit?: number;
    } = {},
  ): Promise<{
    items: E[];
    total: number;
    page: number;
    totalPages: number;
  }> => {
    const page = options.page ?? 1;
    const limit = options.limit ?? 20;
    const [items, total] = await this.getRepository<E>(T).findAndCount({
      where: options.where,
      relations: options.relations,
      order: options.order,
      skip: (page - 1) * limit,
      take: limit,
    });
    return { items, total, page, totalPages: Math.ceil(total / limit) };
  };

  // ─── Soft delete / restore ───────────────────────────────────────────────────

  /**
   * Soft-delete rows matching the predicate (sets deletedAt).
   * Entity must use @DeleteDateColumn.
   */
  public DSoftDelete = async (
    T: new (...args: any[]) => any,
    where: any,
  ): Promise<any> => {
    return this.getRepository<typeof T>(T).softDelete(where);
  };

  /**
   * Restore soft-deleted rows matching the predicate.
   */
  public DRestore = async (
    T: new (...args: any[]) => any,
    where: any,
  ): Promise<any> => {
    return this.getRepository<typeof T>(T).restore(where);
  };

  // ─── Raw SQL ─────────────────────────────────────────────────────────────────

  /**
   * Execute a raw SQL query against the DataSource.
   * @param sql    — parameterised SQL string, e.g. "SELECT * FROM users WHERE id = $1"
   * @param params — bound parameter values
   */
  public DQuery = async <R = any>(
    sql: string,
    params?: any[],
  ): Promise<R[]> => {
    return (this.DataSource as any).query(sql, params);
  };

  // ─── QueryBuilder extras ──────────────────────────────────────────────────────

  /**
   * Run a QueryBuilder and return a single mapped entity (or null).
   */
  async QBGetOne<E extends EntityShape>(
    T: Ctor<E>,
    name?: string,
    build?: (qb: SelectQueryBuilder<E>) => SelectQueryBuilder<E>,
  ): Promise<E | null> {
    let QB = this.QueryBuilder<E>(T, name);
    if (build) QB = build(QB);
    return QB.getOne();
  }

  /**
   * Run a QueryBuilder and return the row count.
   */
  async QBCount<E extends EntityShape>(
    T: Ctor<E>,
    name?: string,
    where?: { value: string; data: any },
  ): Promise<number> {
    let QB = this.QueryBuilder<E>(T, name);
    if (where) QB = QB.where(where.value, where.data);
    return QB.getCount();
  }

  /**
   * Paginated QueryBuilder — returns mapped entities + total count.
   */
  async QBGetPage<E extends EntityShape>(
    T: Ctor<E>,
    name?: string,
    options: {
      select?: any[];
      where?: { value: string; data: any };
      order?: { column: string; direction?: "ASC" | "DESC" };
      page?: number;
      limit?: number;
    } = {},
  ): Promise<{ items: E[]; total: number; page: number; totalPages: number }> {
    const page = options.page ?? 1;
    const limit = options.limit ?? 20;
    let QB = this.QueryBuilder(T, name);
    if (options.select) QB = QB.select(options.select);
    if (options.where) QB = QB.where(options.where.value, options.where.data);
    if (options.order)
      QB = QB.orderBy(options.order.column, options.order.direction ?? "ASC");
    QB = QB.skip((page - 1) * limit).take(limit);
    const [items, total] = await QB.getManyAndCount();
    return { items, total, page, totalPages: Math.ceil(total / limit) };
  }
}
