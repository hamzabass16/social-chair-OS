import Image from "next/image";

import { AppHeader } from "@/components/app/app-header";
import { PageBody } from "@/components/ui/page-body";
import { houseName } from "@/lib/house";

export const metadata = { title: "Floor plans" };

// Example drawings ship with the app. Replace the files in public/floorplans
// with your house's own, keeping the names or updating the paths here.
const PLANS = [
  {
    src: "/floorplans/ground.svg",
    label: "Ground floor",
    drawing: "A-101",
    width: 1200,
    height: 820,
  },
  {
    src: "/floorplans/basement.svg",
    label: "Basement",
    drawing: "A-102",
    width: 1200,
    height: 820,
  },
  {
    src: "/floorplans/darty.svg",
    label: "Darty",
    drawing: "A-103",
    width: 1200,
    height: 820,
  },
];

export default async function FloorplansPage() {
  const house = await houseName();
  return (
    <>
      <AppHeader title="Floor plans" subtitle={house} />
      <PageBody>
        <div className="space-y-8 lg:grid lg:grid-cols-2 lg:gap-8 lg:space-y-0">
          {PLANS.map((plan) => (
            <figure key={plan.src}>
              <figcaption className="mb-2 flex items-baseline justify-between px-1">
                <span className="section-header">{plan.label}</span>
                <span className="data text-caption text-text-tertiary">
                  {plan.drawing}
                </span>
              </figcaption>
              <a
                href={plan.src}
                target="_blank"
                rel="noreferrer"
                className="block overflow-hidden rounded-card border border-hairline bg-surface transition-colors hover:border-text-tertiary"
              >
                <Image
                  src={plan.src}
                  alt={`${plan.label} plan of ${house} with posts marked`}
                  width={plan.width}
                  height={plan.height}
                  className="h-auto w-full"
                  sizes="(max-width: 1024px) 100vw, 50vw"
                  unoptimized
                />
              </a>
            </figure>
          ))}
        </div>
      </PageBody>
    </>
  );
}
