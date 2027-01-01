import type { ArticleBody } from '../article';
import { SHOTS } from '../../page-content';

/** Written by `npm run content`: do not edit by hand. */
export const BODY: ArticleBody = {
  toc: [
    { id: 'ce-que-temps-reel-veut-dire', title: 'Ce que « temps réel » veut dire' },
    {
      id: 'cinq-decisions-qui-deviennent-possibles',
      title: 'Cinq décisions qui deviennent possibles',
    },
    { id: 'une-journee-type', title: 'Une journée type' },
    {
      id: 'le-piege-surveiller-au-lieu-de-piloter',
      title: 'Le piège : surveiller au lieu de piloter',
    },
    { id: 'ce-qu-il-faut-pour-que-cela-marche', title: 'Ce qu’il faut pour que cela marche' },
    { id: 'conclusion', title: 'Conclusion' },
  ],
  parts: [
    {
      html: '<p>La plupart des entreprises connaissent leurs absences. Elles les connaissent trop tard. Un relevé de fin de mois sert à payer. Une information disponible à 8 h sert à décider.</p>\n<p>C’est toute la différence entre un historique et un suivi en temps réel.</p>\n<h2 id="ce-que-temps-reel-veut-dire">Ce que « temps réel » veut dire</h2>\n<p>Un employé pointe. Quelques instants plus tard, le responsable le voit, où qu’il soit. Il n’y a pas de fichier à demander, ni de photo de cahier à attendre.</p>',
    },
    { shot: SHOTS.dashboard },
    {
      html: '<p>Pour être utile, un tableau de bord doit répondre à une question d’un coup d’œil : qui manque, par rapport à ce qui était prévu ? Un nombre de présents seul ne dit rien. « 43 présents sur 46 attendus » permet d’agir.</p>\n<h2 id="cinq-decisions-qui-deviennent-possibles">Cinq décisions qui deviennent possibles</h2>\n<h3 id="remplacer-avant-que-le-client-ne-s-en-apercoive">Remplacer avant que le client ne s’en aperçoive</h3>\n<p>Dans une boutique, un caissier absent à l’ouverture se traduit par une file d’attente à 10 h. Si le gérant le sait à 8 h 05, il peut appeler quelqu’un ou déplacer une personne d’un autre site.</p>\n<h3 id="ouvrir-chaque-site-a-l-heure">Ouvrir chaque site à l’heure</h3>\n<p>Avec plusieurs agences, le premier pointage du matin dit que la porte est ouverte. Son absence à l’heure prévue est une alerte en soi, sans appeler chaque responsable.</p>\n<h3 id="repartir-la-charge-le-jour-meme">Répartir la charge le jour même</h3>\n<p>Deux absents dans la même équipe changent le programme. Autant le savoir avant de lancer une livraison ou un chantier.</p>\n<h3 id="savoir-qui-est-present-en-cas-d-evacuation">Savoir qui est présent en cas d’évacuation</h3>\n<p>Lors d’un incendie ou d’un exercice, il faut une liste des personnes présentes, pas celle des salariés. Un registre à jour donne un point de départ. Il ne remplace pas les consignes de sécurité ni le comptage sur place.</p>\n<h3 id="corriger-un-oubli-pendant-qu-on-s-en-souvient">Corriger un oubli pendant qu’on s’en souvient</h3>\n<p>Une sortie oubliée hier se corrige en une minute. La même, trois semaines plus tard, devient une discussion.</p>\n<h2 id="une-journee-type">Une journée type</h2>\n<p>Voici comment un responsable peut s’en servir, sans passer sa matinée devant l’écran :</p>\n<div class="table-scroll" tabindex="0" role="region" aria-label="Tableau"><table>\n<thead>\n<tr>\n<th>Moment</th>\n<th>Ce qu’il regarde</th>\n<th>Ce qu’il fait</th>\n</tr>\n</thead>\n<tbody><tr>\n<th scope="row">8 h 00</th>\n<td>Les absents du matin</td>\n<td>Appelle, réorganise</td>\n</tr>\n<tr>\n<th scope="row">11 h 00</th>\n<td>Les demandes reçues</td>\n<td>Valide ou refuse</td>\n</tr>\n<tr>\n<th scope="row">17 h 30</th>\n<td>Les départs</td>\n<td>Rien, sauf anomalie</td>\n</tr>\n<tr>\n<th scope="row">Vendredi</th>\n<td>La tendance de la semaine</td>\n<td>En parle à l’équipe</td>\n</tr>\n</tbody></table></div>\n<p>Cinq minutes le matin suffisent. Au-delà, l’outil prend du temps au lieu d’en rendre.</p>\n<h2 id="le-piege-surveiller-au-lieu-de-piloter">Le piège : surveiller au lieu de piloter</h2>\n<p>Le temps réel donne une tentation, celle de commenter chaque minute. Un message à 8 h 03 pour un retard de trois minutes abîme plus de choses qu’il n’en règle.</p>\n<p>Quelques garde-fous :</p>\n<ul>\n<li><strong>Limitez l’accès.</strong> Seules les personnes qui organisent le travail ont besoin du tableau de bord.</li>\n<li><strong>Regardez l’équipe avant l’individu.</strong> La première question est « peut-on travailler normalement ? ».</li>\n<li><strong>Ne suivez pas les personnes entre deux pointages.</strong> Une présence n’est pas une localisation permanente. Informez l’équipe de ce qui est enregistré, et de ce qui ne l’est pas.</li>\n</ul>\n<h2 id="ce-qu-il-faut-pour-que-cela-marche">Ce qu’il faut pour que cela marche</h2>\n<p>Le temps réel ne vaut que si les données de départ sont justes :</p>\n<ol>\n<li>des horaires à jour pour chaque équipe, sinon de faux absents apparaissent ;</li>\n<li>les congés et jours fériés dans le calendrier ;</li>\n<li>un pointage assez rapide pour que tout le monde le fasse ;</li>\n<li>une solution pour les coupures de connexion.</li>\n</ol>\n<p>Le premier point est le plus négligé. Un employé de nuit sans horaire adapté sera signalé absent chaque matin, et le responsable cessera vite de regarder le tableau.</p>\n<h2 id="conclusion">Conclusion</h2>\n<p>Le suivi en temps réel ne sert pas à tout voir. Il sert à apprendre une chose importante assez tôt pour agir. Commencez par une seule question, « qui manque ce matin ? », et construisez le reste ensuite.</p>\n<p>Le tableau de bord de PointQR compare les présents aux attendus, site par site. Voyez comment il s’intègre à une <a href="/entreprises">entreprise avec plusieurs sites</a>, ou <a href="/contact">demandez une démonstration</a> avec vos propres horaires.</p>',
    },
  ],
};
