import { useEffect, useState } from 'react';

/** Opens a dialog when the URL carries `?add`, which the command menu uses. */
export function useAddParam() {
  const [open, setOpen] = useState(false);
  const search = location.search;
  useEffect(() => {
    if (new URLSearchParams(search).has('add')) {
      setOpen(true);
      history.replaceState({}, '', location.pathname);
    }
  }, [search]);
  return [open, setOpen];
}
