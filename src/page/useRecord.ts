import { useEffect, useState } from "react";

/** One of the lists that Off-Peak keeps, fetched once. Null until it arrives. */
export function useRecord<T>(path: string): { items: T[] | null; failed: boolean } {
  const [items, setItems] = useState<T[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    fetch(path)
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error("No record"))))
      .then(setItems)
      .catch(() => setFailed(true));
  }, [path]);

  return { items, failed };
}
