/** Plain-French names of the audit trail actions (unknown ones fall back to a readable form). */
const LABELS: Record<string, string> = {
  'auth.login': 'Connexion',
  'auth.mfa_enrolled': 'Double authentification activée',
  'auth.mfa_reset': 'Double authentification réinitialisée',
  'auth.password_changed': 'Mot de passe changé',
  'auth.password_reset_requested': 'Mot de passe oublié demandé',
  'auth.password_reset_issued': 'Lien de réinitialisation envoyé',
  'agent.created': 'Agent créé',
  'agent.updated': 'Agent modifié',
  'agent.deleted': 'Agent supprimé',
  'agent.activated': 'Agent activé',
  'agent.deactivated': 'Agent désactivé',
  'agent.imported': 'Agents importés',
  'agent.invited': 'Agent invité',
  'agent.joined': 'Agent a rejoint l’entreprise',
  'agent.join_approved': 'Adhésion validée',
  'agent.join_rejected': 'Adhésion refusée',
  'agent.badge_rotated': 'Badge renouvelé',
  'billing.payment_received': 'Paiement reçu',
  'checkin.corrected': 'Pointage corrigé',
  'company.onboarded': 'Entreprise créée par l’équipe',
  'company.signed_up': 'Inscription d’une entreprise',
  'company.email_confirmed': 'E-mail d’inscription confirmé',
  'company.updated': 'Entreprise modifiée',
  'company.settings_updated': 'Paramètres de l’entreprise modifiés',
  'company.archived': 'Entreprise archivée',
  'company.deleted': 'Entreprise supprimée',
  'company.owner_reassigned': 'Administrateur principal changé (équipe)',
  'company.owner_transferred': 'Administrateur principal transféré',
  'device.bound': 'Téléphone activé',
  'device.revoked': 'Téléphone révoqué',
  'join_code.created': 'Code d’adhésion créé',
  'join_code.revoked': 'Code d’adhésion révoqué',
  'kiosk.paired': 'Borne connectée',
  'kiosk.revoked': 'Borne révoquée',
  'kiosk.deleted': 'Borne supprimée',
  'kiosk.key_rotated': 'Clé de borne renouvelée',
  'kiosk.pairing_code_created': 'Code d’appairage de borne créé',
  'period.closed': 'Période clôturée',
  'period.reopened': 'Période rouverte',
  'profile.updated': 'Profil modifié',
  'request.created': 'Demande créée',
  'request.cancelled': 'Demande annulée',
  'site.created': 'Site créé',
  'site.printed_qr_rotated': 'QR imprimé du site renouvelé',
  'support.access_opened': 'Assistance supervisée ouverte',
  'support.access_ended': 'Assistance supervisée terminée',
  'user.created': 'Compte créé',
  'user.updated': 'Compte modifié',
  'user.unlocked': 'Compte déverrouillé',
  'user.superadmin_created': 'Compte équipe PointQR créé',
  'platform.member_created': 'Membre de l’équipe créé',
  'platform.member_updated': 'Membre de l’équipe modifié',
  'platform.user_blocked': 'Compte bloqué (équipe)',
  'platform.user_unblocked': 'Compte débloqué (équipe)',
  'platform.user_sessions_ended': 'Sessions fermées (équipe)',
  'platform.viewed': 'Consultation par l’équipe',
  'api.create': 'Création',
  'api.update': 'Modification',
  'api.delete': 'Suppression',
  'api.denied': 'Accès refusé',
};

const VERBS: Record<string, string> = {
  created: 'créé',
  updated: 'modifié',
  deleted: 'supprimé',
  revoked: 'révoqué',
  approved: 'validé',
  rejected: 'refusé',
};

export function auditLabel(action: string): string {
  if (LABELS[action]) return LABELS[action];
  const [subject, verb] = action.split('.');
  const words = (subject ?? action).replace(/_/g, ' ');
  return verb ? `${capitalize(words)} ${VERBS[verb] ?? verb.replace(/_/g, ' ')}` : action;
}

/** Danger: refusals, deletions, blocks — shown in red in the trail. */
export function auditIsSensitive(action: string): boolean {
  return /denied|deleted|delete$|blocked|revoked|mfa_reset|support\.access/.test(action);
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
