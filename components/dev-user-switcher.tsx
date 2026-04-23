"use client";

import * as React from "react";
import { loginAsDevUser, logoutDevUser } from "@/lib/auth/dev-login";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { ChevronDown } from "lucide-react";

type DevUser = {
  userId: string;
  userName: string;
  userRole?: string;
  firmId: string;
  firmName: string;
};

export function DevUserSwitcher({
  currentUserId,
  currentFirmName,
  currentUserName,
  users,
}: {
  currentUserId: string;
  currentFirmName: string;
  currentUserName: string;
  users: DevUser[];
}) {
  const [pending, startTransition] = React.useTransition();
  return (
    <div className="flex items-center gap-2">
      <span className="rounded-md bg-yellow-200/60 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-yellow-900">
        Dev only — not for production
      </span>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm" disabled={pending}>
            {currentUserName} · {currentFirmName}
            <ChevronDown className="ml-1 h-3 w-3" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          <DropdownMenuLabel>Switch user (RLS via cookie)</DropdownMenuLabel>
          <DropdownMenuSeparator />
          {users.map((u) => (
            <DropdownMenuItem
              key={u.userId}
              disabled={u.userId === currentUserId || pending}
              onSelect={(e) => {
                e.preventDefault();
                const fd = new FormData();
                fd.set("userId", u.userId);
                fd.set("firmId", u.firmId);
                startTransition(() => {
                  void loginAsDevUser(fd);
                });
              }}
              className="flex-col items-start"
            >
              <span className="font-medium">{u.userName}</span>
              <span className="text-xs text-muted-foreground">
                {u.firmName}
                {u.userRole && <span className="ml-1 rounded-full bg-muted px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider">{u.userRole.replace("_", " ")}</span>}
              </span>
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onSelect={(e) => {
              e.preventDefault();
              startTransition(() => {
                void logoutDevUser();
              });
            }}
          >
            Log out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
