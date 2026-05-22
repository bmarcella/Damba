import type {
  Request as ExpressRequest,
  Response as ExpressResponse,
  NextFunction as ExpressNextFunction,
} from "express";

export type DRequest = ExpressRequest;
export type DResponse = ExpressResponse;
export type DNext = ExpressNextFunction;

export type {
  ExpressRequest as Request,
  ExpressResponse as Response,
  ExpressNextFunction as NextFunction,
};
