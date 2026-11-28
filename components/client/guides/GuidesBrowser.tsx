"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import type { Guide } from "@/lib/guides";
import { groupGuidesByCategory, guideCategoryAnchor, searchGuides } from "@/lib/guides";

export function GuidesBrowser({ guides }: { guides: Guide[] }) {
  const [query, setQuery] = useState("");

  if (guides.length === 0) {
    return (
      <Card>
        <CardBody className="space-y-3 text-center">
          <p className="text-sm text-ink">No guides yet.</p>
          <div className="flex justify-center">
            <Button variant="primary" href="/support/new">
              Submit a ticket
            </Button>
          </div>
        </CardBody>
      </Card>
    );
  }

  const groups = groupGuidesByCategory(searchGuides(guides, query));

  return (
    <div className="space-y-6">
      <Input
        label="Search guides"
        type="search"
        placeholder="Search for a topic, for example 'password' or 'automations'"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />

      {groups.length === 0 ? (
        <Card>
          <CardBody className="space-y-3">
            <p className="text-sm text-ink">No guides match &apos;{query.trim()}&apos;.</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => setQuery("")}>
                Clear search
              </Button>
              <Button variant="primary" href="/support/new">
                Submit a ticket
              </Button>
            </div>
          </CardBody>
        </Card>
      ) : (
        groups.map((group) => (
          <section
            key={group.category}
            id={guideCategoryAnchor(group.category)}
            className="scroll-mt-6 space-y-3"
          >
            <h2 className="text-sm font-semibold text-ink">{group.category}</h2>
            <ul className="space-y-3">
              {group.guides.map((guide) => (
                <li key={guide.id}>
                  <Card>
                    <CardBody className="space-y-1">
                      <Badge tone="neutral">{guide.category}</Badge>
                      <h3 className="text-base font-semibold text-ink">
                        <Link
                          href={`/support/guides/${guide.slug}?from=help_centre`}
                          className="underline-offset-2 hover:underline"
                        >
                          {guide.title}
                        </Link>
                      </h3>
                      <p className="text-sm text-muted">{guide.excerpt}</p>
                      <Link
                        href={`/support/guides/${guide.slug}?from=help_centre`}
                        className="inline-block text-sm text-accent underline-offset-2 hover:underline"
                      >
                        Read guide
                      </Link>
                    </CardBody>
                  </Card>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}
