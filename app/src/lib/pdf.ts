import * as pdfkit from "pdfkit";
import PDFDocument from "pdfkit";
// Chemins relatifs : les deux polices sont ainsi incluses dans le code de l'application elle-même.
import Helvetica from "../../node_modules/pdfkit/js/standard-fonts/Helvetica.cjs";
import HelveticaBold from "../../node_modules/pdfkit/js/standard-fonts/HelveticaBold.cjs";

// pdfkit charge normalement ses polices depuis son dossier d'installation, absent du code déployé :
// on les enregistre ici une fois pour toutes. Tout PDF se crée en passant par ce module.
const register = (pdfkit as unknown as { registerStdFonts?: (...fonts: unknown[]) => void; default?: { registerStdFonts?: (...fonts: unknown[]) => void } });
(register.registerStdFonts ?? register.default?.registerStdFonts)?.(Helvetica, HelveticaBold);

export { PDFDocument };
