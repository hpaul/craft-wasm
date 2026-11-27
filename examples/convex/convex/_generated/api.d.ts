/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as deck from "../deck.js";
import type * as deckEdge from "../deckEdge.js";
import type * as design from "../design.js";
import type * as designEdge from "../designEdge.js";
import type * as document from "../document.js";
import type * as edge from "../edge.js";
import type * as node from "../node.js";
import type * as pdf from "../pdf.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  deck: typeof deck;
  deckEdge: typeof deckEdge;
  design: typeof design;
  designEdge: typeof designEdge;
  document: typeof document;
  edge: typeof edge;
  node: typeof node;
  pdf: typeof pdf;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
