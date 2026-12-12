import React from "react";

export interface NextLinkProps extends React.AnchorHTMLAttributes<HTMLAnchorElement> {
  readonly href: string;
  readonly children?: React.ReactNode;
}

function toHashHref(href: string): string {
  if (href.startsWith("http") || href.startsWith("#")) {
    return href;
  }
  const normalized = href.startsWith("/") ? href : `/${href}`;
  return `#${normalized}`;
}

export default function Link({ href, onClick, children, ...rest }: NextLinkProps): React.ReactElement {
  const hashHref = toHashHref(href);

  const handleClick = (event: React.MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    if (event.defaultPrevented) {
      return;
    }
    if (!href.startsWith("http") && !href.startsWith("#")) {
      event.preventDefault();
      window.location.hash = hashHref;
      window.dispatchEvent(new HashChangeEvent("hashchange"));
      try {
        window.parent?.postMessage({ type: "stagebuddy:studio-route", path: href }, "*");
      } catch {
        // Ignore cross-origin frame messaging
      }
    }
  };

  return (
    <a href={hashHref} onClick={handleClick} {...rest}>
      {children}
    </a>
  );
}
