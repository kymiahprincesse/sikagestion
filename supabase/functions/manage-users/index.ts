// Fonction Edge Supabase — gestion des utilisateurs (création, suppression, mots de passe)
// La clé service_role reste côté serveur (secret Supabase) et n'est JAMAIS envoyée au navigateur.
// Chaque appel exige un jeton de session Supabase valide appartenant à un ADMIN ou SUPER_ADMIN actif.

import { createClient } from 'npm:@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })

const VALID_ROLES = ['ADMIN', 'COMPTABLE', 'SECRETAIRE', 'TECHNICIEN', 'USER', 'VIEWER', 'SUPER_ADMIN']
const normRole = (r: unknown) => String(r || '').trim().toUpperCase().replace(/\s+/g, '_')

function validerMotDePasse(pwd: unknown): string | null {
  const p = String(pwd || '')
  if (p.length < 8) return 'Le mot de passe doit contenir au moins 8 caractères'
  if (!/[A-Z]/.test(p) || !/[a-z]/.test(p) || !/[0-9]/.test(p)) {
    return 'Le mot de passe doit contenir une majuscule, une minuscule et un chiffre'
  }
  return null
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'Méthode non autorisée' }, 405)

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!supabaseUrl || !serviceKey) return json({ error: 'Configuration serveur manquante' }, 500)

  // 1. Vérifier le jeton de l'appelant
  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '')
  if (!token) return json({ error: 'Authentification requise' }, 401)

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })

  const { data: userData, error: userError } = await admin.auth.getUser(token)
  if (userError || !userData?.user) return json({ error: 'Session invalide ou expirée' }, 401)

  const callerAuthId = userData.user.id
  const callerEmail = (userData.user.email || '').toLowerCase()

  // 2. Vérifier que l'appelant est un administrateur actif
  let callerRow: any = null
  {
    const { data } = await admin.from('utilisateurs').select('*').eq('auth_user_id', callerAuthId).maybeSingle()
    callerRow = data
  }
  if (!callerRow && callerEmail) {
    const { data } = await admin.from('utilisateurs').select('*').ilike('email', callerEmail).maybeSingle()
    callerRow = data
  }
  const callerRole = normRole(callerRow?.role)
  if (!callerRow || callerRow.is_actif === false || !['ADMIN', 'SUPER_ADMIN'].includes(callerRole)) {
    return json({ error: 'Accès refusé : réservé aux administrateurs actifs' }, 403)
  }

  let body: any
  try {
    body = await req.json()
  } catch {
    return json({ error: 'Requête invalide' }, 400)
  }
  const action = body?.action
  const payload = body?.payload || {}

  try {
    if (action === 'create') {
      const email = String(payload.email || '').trim().toLowerCase()
      const nom = String(payload.nom || '').trim()
      const role = normRole(payload.role || 'TECHNICIEN')
      const password = String(payload.password || '')
      if (!email || !email.includes('@')) return json({ error: 'Email invalide' }, 400)
      if (!nom) return json({ error: 'Nom obligatoire' }, 400)
      if (!VALID_ROLES.includes(role)) return json({ error: `Rôle invalide : ${role}` }, 400)
      if (role === 'SUPER_ADMIN' && callerRole !== 'SUPER_ADMIN') {
        return json({ error: 'Seul un SUPER_ADMIN peut créer un SUPER_ADMIN' }, 403)
      }
      const pwdError = validerMotDePasse(password)
      if (pwdError) return json({ error: pwdError }, 400)

      const { data: existing } = await admin.from('utilisateurs').select('id').ilike('email', email).maybeSingle()
      if (existing) return json({ error: 'Cet email est déjà utilisé' }, 409)

      const { data: authData, error: authError } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { nom, role },
      })
      if (authError || !authData?.user) return json({ error: authError?.message || 'Création du compte Auth impossible' }, 400)

      const fullRow: Record<string, unknown> = {
        email,
        nom,
        role,
        telephone: payload.telephone || null,
        is_actif: true,
        auth_user_id: authData.user.id,
      }
      let inserted: any = null
      let insertError: any = null
      // Certaines colonnes (auth_user_id, login, telephone) peuvent ne pas exister selon la base : on retire au besoin.
      const optionalKeys = ['auth_user_id', 'login', 'telephone']
      const row = { ...fullRow }
      for (let attempt = 0; attempt <= optionalKeys.length; attempt++) {
        const res = await admin.from('utilisateurs').insert(row).select().single()
        if (!res.error) {
          inserted = res.data
          insertError = null
          break
        }
        insertError = res.error
        const msg = String(res.error.message || '')
        const missing = optionalKeys.find((k) => k in row && msg.includes(k))
        if (!missing) break
        delete row[missing]
      }

      if (insertError || !inserted) {
        await admin.auth.admin.deleteUser(authData.user.id).catch(() => {})
        return json({ error: insertError?.message || 'Insertion utilisateur impossible' }, 400)
      }
      return json({ user: { ...inserted, auth_user_id: authData.user.id } })
    }

    if (action === 'delete') {
      const authUserId = payload.auth_user_id || null
      let target: any = null
      if (payload.id) {
        const { data } = await admin.from('utilisateurs').select('*').eq('id', payload.id).maybeSingle()
        target = data
      }
      if (!target && authUserId) {
        const { data } = await admin.from('utilisateurs').select('*').eq('auth_user_id', authUserId).maybeSingle()
        target = data
      }
      const targetRole = normRole(target?.role)
      if (target?.auth_user_id && target.auth_user_id === callerAuthId) {
        return json({ error: 'Vous ne pouvez pas supprimer votre propre compte' }, 400)
      }
      if (targetRole === 'SUPER_ADMIN' && callerRole !== 'SUPER_ADMIN') {
        return json({ error: 'Impossible de supprimer le SUPER_ADMIN' }, 403)
      }
      if (targetRole === 'ADMIN' || targetRole === 'SUPER_ADMIN') {
        const { data: admins } = await admin.from('utilisateurs').select('id, role').eq('is_actif', true)
        const nb = (admins || []).filter((u: any) => ['ADMIN', 'SUPER_ADMIN'].includes(normRole(u.role))).length
        if (nb <= 1 && !authUserId) return json({ error: 'Impossible de supprimer le dernier administrateur actif' }, 400)
      }
      if (authUserId) {
        const { error } = await admin.auth.admin.deleteUser(authUserId)
        if (error) return json({ error: `Suppression du compte Auth impossible : ${error.message}` }, 400)
      }
      if (payload.id) {
        const { error: rowError } = await admin.from('utilisateurs').delete().eq('id', payload.id)
        if (rowError) return json({ error: `Suppression de la fiche impossible : ${rowError.message}` }, 400)
      } else if (authUserId) {
        await admin.from('utilisateurs').delete().eq('auth_user_id', authUserId)
      }
      return json({ success: true })
    }

    if (action === 'update-password') {
      const authUserId = payload.auth_user_id
      if (!authUserId) return json({ error: 'Compte Supabase Auth non lié' }, 400)
      const pwdError = validerMotDePasse(payload.new_password)
      if (pwdError) return json({ error: pwdError }, 400)
      const { error } = await admin.auth.admin.updateUserById(authUserId, { password: payload.new_password })
      if (error) return json({ error: error.message }, 400)
      return json({ success: true })
    }

    if (action === 'link-auth') {
      const email = String(payload.email || '').trim().toLowerCase()
      const password = String(payload.password || '')
      if (!email || !email.includes('@')) return json({ error: 'Email invalide' }, 400)
      const pwdError = validerMotDePasse(password)
      if (pwdError) return json({ error: pwdError }, 400)

      const { data: authData, error: authError } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
      })
      if (authError) {
        if (String(authError.message || '').toLowerCase().includes('already')) {
          const { data: list, error: listError } = await admin.auth.admin.listUsers()
          if (listError) return json({ error: listError.message }, 400)
          const existing = list.users.find((u) => (u.email || '').toLowerCase() === email)
          if (!existing) return json({ error: 'Compte Auth introuvable' }, 404)
          const { error: updError } = await admin.auth.admin.updateUserById(existing.id, { password })
          if (updError) return json({ error: updError.message }, 400)
          return json({ user: { auth_user_id: existing.id } })
        }
        return json({ error: authError.message }, 400)
      }
      return json({ user: { auth_user_id: authData.user.id } })
    }

    if (action === 'send-reset-email') {
      const email = String(payload.email || '').trim().toLowerCase()
      if (!email || !email.includes('@')) return json({ error: 'Email invalide' }, 400)
      const rawRedirect = String(payload.redirectTo || Deno.env.get('APP_URL') || '').trim().replace(/\/$/, '')
      const redirectTo = rawRedirect
        ? (rawRedirect.endsWith('/reset-password') ? rawRedirect : `${rawRedirect}/reset-password`)
        : undefined
      const { error } = await admin.auth.resetPasswordForEmail(
        email,
        redirectTo ? { redirectTo } : undefined,
      )
      if (error) return json({ error: error.message }, 400)
      return json({ success: true })
    }

    if (action === 'list-users') {
      const { data, error } = await admin.auth.admin.listUsers()
      if (error) return json({ error: error.message }, 400)
      return json({ users: (data?.users || []).map((u) => ({ id: u.id, email: u.email })) })
    }

    return json({ error: `Action non supportée : ${action}` }, 400)
  } catch (err) {
    return json({ error: (err as Error)?.message || 'Erreur serveur' }, 500)
  }
})
