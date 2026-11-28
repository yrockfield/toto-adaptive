"use client";

import React from "react";

interface MarkdownRendererProps {
  content: string;
  className?: string;
}

/**
 * インライン要素（**太字**, `コード`）をReactノードに変換
 */
function renderInline(text: string): React.ReactNode[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return tokens.map((token, idx) => {
    if (token.startsWith("**") && token.endsWith("**") && token.length > 4) {
      return (
        <strong key={idx} className="font-bold text-indigo-200">
          {token.slice(2, -2)}
        </strong>
      );
    }
    if (token.startsWith("`") && token.endsWith("`") && token.length > 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 rounded bg-slate-800 text-amber-300 font-mono text-xs border border-slate-700"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{token}</React.Fragment>;
  });
}

/**
 * 軽量・安全なMarkdownレンダラー（見出し・箇条書き・番号リスト・引用・太字・コード対応）
 */
export function MarkdownRenderer({
  content,
  className = "",
}: MarkdownRendererProps) {
  const lines = content.split(/\r?\n/);
  const elements: React.ReactNode[] = [];
  let listBuffer: { type: "ul" | "ol"; items: string[] } | null = null;

  const flushList = (keyPrefix: number) => {
    if (!listBuffer) return;
    if (listBuffer.type === "ul") {
      elements.push(
        <ul
          key={`list-${keyPrefix}`}
          className="list-disc list-inside space-y-1.5 my-2 text-slate-200 pl-1"
        >
          {listBuffer.items.map((item, idx) => (
            <li key={idx} className="leading-relaxed">
              {renderInline(item)}
            </li>
          ))}
        </ul>
      );
    } else {
      elements.push(
        <ol
          key={`list-${keyPrefix}`}
          className="list-decimal list-inside space-y-1.5 my-2 text-slate-200 pl-1"
        >
          {listBuffer.items.map((item, idx) => (
            <li key={idx} className="leading-relaxed">
              {renderInline(item)}
            </li>
          ))}
        </ol>
      );
    }
    listBuffer = null;
  };

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();

    if (!line) {
      flushList(idx);
      return;
    }

    if (line === "---" || line === "***") {
      flushList(idx);
      elements.push(
        <hr key={`hr-${idx}`} className="border-slate-800 my-3" />
      );
      return;
    }

    if (line.startsWith("### ")) {
      flushList(idx);
      elements.push(
        <h4
          key={`h3-${idx}`}
          className="font-bold text-sm text-indigo-300 mt-3.5 mb-1.5 flex items-center gap-1.5 border-b border-slate-800/80 pb-1"
        >
          {renderInline(line.slice(4))}
        </h4>
      );
      return;
    }

    if (line.startsWith("## ")) {
      flushList(idx);
      elements.push(
        <h3
          key={`h2-${idx}`}
          className="font-bold text-base text-slate-100 mt-4 mb-2 border-b border-slate-800 pb-1"
        >
          {renderInline(line.slice(3))}
        </h3>
      );
      return;
    }

    if (line.startsWith("# ")) {
      flushList(idx);
      elements.push(
        <h2
          key={`h1-${idx}`}
          className="font-bold text-base text-white mt-4 mb-2"
        >
          {renderInline(line.slice(2))}
        </h2>
      );
      return;
    }

    if (line.startsWith("> ")) {
      flushList(idx);
      elements.push(
        <blockquote
          key={`bq-${idx}`}
          className="border-l-2 border-indigo-500 bg-indigo-500/10 px-3 py-2 rounded-r-lg text-xs text-indigo-200 my-2"
        >
          {renderInline(line.slice(2))}
        </blockquote>
      );
      return;
    }

    if (line.startsWith("- ") || line.startsWith("* ")) {
      const itemText = line.slice(2).trim();
      if (!listBuffer || listBuffer.type !== "ul") {
        flushList(idx);
        listBuffer = { type: "ul", items: [itemText] };
      } else {
        listBuffer.items.push(itemText);
      }
      return;
    }

    const olMatch = line.match(/^\d+\.\s+(.*)$/);
    if (olMatch) {
      const itemText = olMatch[1].trim();
      if (!listBuffer || listBuffer.type !== "ol") {
        flushList(idx);
        listBuffer = { type: "ol", items: [itemText] };
      } else {
        listBuffer.items.push(itemText);
      }
      return;
    }

    flushList(idx);
    elements.push(
      <p key={`p-${idx}`} className="text-xs text-slate-200 leading-relaxed my-1.5">
        {renderInline(line)}
      </p>
    );
  });

  flushList(lines.length);

  return <div className={`space-y-1 ${className}`}>{elements}</div>;
}

