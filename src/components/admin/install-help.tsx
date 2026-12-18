"use client";

import { useEffect, useState } from "react";
import { Button, Card } from "../ui";

type PromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

const KEY = "cebador-install-hidden";

/** Help to install the panel as an app. Only shown in the admin panel. */
export function InstallHelp() {
  const [evt, setEvt] = useState<PromptEvent | null>(null);
  const [show, setShow] = useState(false);
  const [ios, setIos] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (standalone || localStorage.getItem(KEY)) return;
    const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setIos(isIos);
    if (isIos) setShow(true);
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setEvt(e as PromptEvent);
      setShow(true);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  if (!show) return null;
  const hide = () => {
    localStorage.setItem(KEY, "1");
    setShow(false);
  };
  return (
    <Card className="mb-5 flex flex-wrap items-center gap-3 border-mate-200 bg-mate-50 p-4">
      <div className="min-w-0 flex-1 text-sm text-mate-900">
        <p className="font-medium">Instalá Cebador como app</p>
        {ios ? (
          <p>
            En Safari tocá <strong>Compartir</strong> y después <strong>Agregar a inicio</strong>. Así lo abrís como una
            app, sin buscar el link.
          </p>
        ) : (
          <p>Lo abrís desde el escritorio o el inicio del celular, como cualquier app.</p>
        )}
      </div>
      {evt && (
        <Button
          size="sm"
          onClick={async () => {
            await evt.prompt();
            await evt.userChoice;
            setEvt(null);
            setShow(false);
          }}
        >
          Instalar
        </Button>
      )}
      <Button size="sm" variant="ghost" onClick={hide}>
        Ahora no
      </Button>
    </Card>
  );
}
