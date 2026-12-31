import type { FormEvent } from "react";

/**
 * Handler de `onSubmit` que entrega o FormData do formulário.
 *
 * Use no lugar de `<form action={funcao}>`: a partir do React 19, `action`
 * limpa os campos ao terminar, mesmo quando o salvamento falha, e a pessoa
 * perderia o que digitou.
 */
export function aoEnviar(enviar: (formData: FormData) => void) {
  return (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    enviar(new FormData(e.currentTarget));
  };
}
