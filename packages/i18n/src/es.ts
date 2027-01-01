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
  choices: {
    system: "Sistema",
    light: "Claro",
    dark: "Oscuro",
    english: "English",
    spanish: "Español",
  },
  preferences: {
    language: "Idioma",
    appearance: "Apariencia",
    numberFormat: "Formato de números",
    timeZone: "Zona horaria",
    noTimeZones: "Ninguna zona horaria coincide",
    timeFormat: "Formato de hora",
    commaDot: "Perú, México",
    dotComma: "España, Argentina",
    spaceComma: "Francia",
  },
  profile: {
    firstName: "Nombre",
    lastName: "Apellido",
    required: "Este dato es obligatorio",
    uploadPhoto: "Subir foto",
    photoHint: "Opcional. PNG o JPG",
    photoError: "No se pudo leer esta imagen. Elige un PNG o JPG",
  },
  onboarding: {
    step: "Paso {{current}} de {{total}}",
    back: "Atrás",
    next: "Continuar",
    finish: "Empezar",
    welcomeTitle: "Te damos la bienvenida a Mora",
    welcomeDescription:
      "Elige cómo quieres verla. Puedes cambiarlo en Ajustes.",
    profileTitle: "Tu perfil",
    profileDescription: "Todo se guarda solo en este equipo.",
    formatsTitle: "Números y fechas",
    formatsDescription: "Así se escribirán en tus gráficos.",
    sampleTitle: "Ventas de 2025",
    saved: "Tu perfil está listo",
  },
  settings: {
    title: "Ajustes",
    close: "Cerrar ajustes",
    saved: "Cambios guardados",
    profile: "Perfil",
    photo: "Foto",
    optional: "Opcional",
    change: "Cambiar",
    region: "Idioma y región",
    timeZoneHint: "Las fechas se guardan en UTC",
    appearance: "Apariencia",
    appearanceHint: "Afecta la interfaz. Los gráficos siguen su propio tema.",
    data: "Datos locales",
    dataSize: "Proyectos, marcas y temas",
    folder: "Carpeta",
    folderHint: "Todo está en este equipo",
    openFolder: "Abrir",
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
