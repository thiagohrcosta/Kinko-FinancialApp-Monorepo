import { render } from "@testing-library/react";
import { cloneElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { NoticeProvider } from "@/app/dashboard/_components/notice";

type Server = (props: unknown) => Promise<ReactNode>;

/** Runs the async Server Components of a page, as Next does, and leaves the rest to React. */
async function resolve(node: ReactNode): Promise<ReactNode> {
  if (Array.isArray(node)) return Promise.all(node.map(resolve));
  if (!isValidElement(node)) return node;
  const { type, props } = node as ReactElement<{ children?: ReactNode }>;
  if (typeof type === "function" && type.constructor.name === "AsyncFunction") return resolve(await (type as unknown as Server)(props));
  if (props.children === undefined) return node;
  const children = await resolve(props.children);
  return Array.isArray(children) ? cloneElement(node, undefined, ...children) : cloneElement(node, undefined, children);
}

/** Inside the layout's notice, like every dashboard page. */
export async function renderPage(page: ReactNode) {
  return render(<NoticeProvider>{await resolve(page)}</NoticeProvider>);
}

export const props = (params: Record<string, string> = {}, search: Record<string, string> = {}) =>
  ({ params: Promise.resolve(params), searchParams: Promise.resolve(search) }) as never;
