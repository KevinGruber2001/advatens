import { Trans } from "@lingui/react/macro"
import { cn } from "@/lib/utils"

/** Who the weather forecast is by, under whatever shows it. */
function ForecastCredit({ source, className }: { source: string | undefined; className?: string }) {
  if (source !== "open-meteo") return null
  return (
    <p className={cn("text-xs text-muted-foreground", className)}>
      <Trans>
        Weather data by{" "}
        <a className="underline" href="https://open-meteo.com/" target="_blank" rel="noreferrer">
          Open-Meteo.com
        </a>
      </Trans>
    </p>
  )
}

export default ForecastCredit
