import { Code2Icon, FileTextIcon, MessageCircleIcon, Table2Icon } from "lucide-react";

import type { ModeIcon as ModeIconName } from "@/lib/modes";

export function ModeIcon({
  icon,
  className,
}: {
  icon: ModeIconName;
  className?: string;
}) {
  switch (icon) {
    case "document":
      return <FileTextIcon className={className} />;
    case "spreadsheet":
      return <Table2Icon className={className} />;
    case "code":
      return <Code2Icon className={className} />;
    default:
      return <MessageCircleIcon className={className} />;
  }
}
