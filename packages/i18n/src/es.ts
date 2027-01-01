import type { en } from "./en";

/** Spanish texts. A missing key is a type error. */
export const es: typeof en = {
  common: {
    loading: "Cargando",
    retry: "Reintentar",
    undo: "Deshacer",
  },
  navigation: {
    label: "Principal",
    projects: "Proyectos",
    brands: "Marcas",
    settings: "Ajustes",
  },
  errors: {
    title: "Algo salió mal",
    unknown: "Inténtalo otra vez. Si sigue pasando, reinicia Mora.",
    newerVersion:
      "Tus datos se guardaron con una versión más nueva de Mora. Actualiza la app para abrirlos. No se cambió nada.",
    notFound: "Ya no existe. Puede que se haya eliminado.",
    files:
      "Mora no pudo usar su carpeta de datos. Revisa que el disco tenga espacio y que tengas permiso.",
  },
};
