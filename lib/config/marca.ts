// Único sitio donde se define la marca (sección "Entorno del proyecto" de la especificación).
// Cambiar de nombre es editar este archivo (más la semilla y los textos legales si lo mencionan).
// Los prefijos de ticket (TK-) y de recibo (RC-) no dependen del nombre.

export const marca = {
  /** Nombre completo. Provisional. */
  nombre: "webServicios",
  /** Nombre corto para el manifest y espacios reducidos. */
  nombreCorto: "webServicios",
  /** Frase corta para metadatos y el manifest. */
  lema: "Profesionales del hogar de confianza en Ciudad Real",
  /**
   * Dominio propio. Pendiente de comprar: mientras tanto se usa un dominio reservado
   * (.example) que no puede pertenecer a nadie. Las URLs absolutas salen de NEXT_PUBLIC_SITE_URL.
   */
  dominio: "webservicios.example",
  /** Buzón remitente de los avisos (sección 7.3). */
  get emailRemitente() {
    return `avisos@${this.dominio}`;
  },
  /** Remitente con nombre, tal como lo verá el destinatario. */
  get remitente() {
    return `${this.nombre} <${this.emailRemitente}>`;
  },
  ciudad: "Ciudad Real",
} as const;

export type Marca = typeof marca;
