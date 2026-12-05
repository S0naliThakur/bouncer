import { EXPLORER } from "@/lib/settings";
import { short } from "@/lib/format";
import { ExternalLink } from "../ui/external-link";

export function TxLink({ hash }: { hash: string }) {
  return (
    <ExternalLink href={`${EXPLORER}/tx/${hash}`} withArrow>
      {short(hash)}
    </ExternalLink>
  );
}

export function AddressLink({ address }: { address: string }) {
  return <ExternalLink href={`${EXPLORER}/address/${address}`}>{short(address)}</ExternalLink>;
}
