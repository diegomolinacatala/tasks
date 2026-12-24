import { useEffect, useState } from 'react'
import { MAX_BASKET_NAME } from '../../lib/baskets'
import { isNative } from '../../lib/platform'
import { haptic } from '../../lib/platform/feedback'
import { joinAppUrl, joinWebUrl } from '../../lib/sync/links'
import type { Invitation } from '../../lib/sync/links'
import type { MemberView } from '../../lib/sync/runtime'
import { useCopy } from '../../state/LanguageProvider'
import { useDispatch } from '../../state/StoreProvider'
import type { SharedBasket } from '../../types'
import { SettingsSheetTitle } from '../settings/SettingsRow'
import { errorText } from '../sync/names'
import { QrCode } from '../sync/QrCode'
import { useSync } from '../sync/SyncProvider'
import { changesOf, edited, followed, startEdit } from '../task/liveEdit'
import { Sheet } from '../ui/Sheet'
import { useToast } from '../ui/Toast'
import { forgetInvite, keepInvite, keptInvite } from './keptInvite'
import '../sync/sync.css'

const COPY = {
  es: {
    members: 'Miembros',
    owner: 'Dueño',
    you: 'Tú',
    loading: 'Cargando…',
    invite: 'Invitar',
    inviteHint: 'Que lo escaneen con la Cámara del iPhone, o mándales el enlace. Vale una semana; necesitan la app de Tasks.',
    share: 'Mandar el enlace',
    shareText: (name: string) => `Únete a la cesta «${name}» en Tasks:`,
    copied: 'Enlace copiado',
    onlyOwner: 'Solo quien la creó puede invitar.',
    remove: 'Echar',
    confirm: '¿Seguro?',
    removed: (name: string) => `${name} ya no está en la cesta. Las invitaciones de antes ya no valen.`,
    rename: 'Nombre',
    leave: 'Salir de la cesta',
    leaveConfirm: 'Toca otra vez para salir',
    leaveNote: (owner: boolean) =>
      owner ? 'Si sales, pasará a ser de quien lleve más tiempo en ella; si no queda nadie, se borra.' : 'Desaparece de tus dispositivos; los demás la siguen teniendo.',
    left: (name: string) => `Has salido de «${name}».`,
  },
  en: {
    members: 'Members',
    owner: 'Owner',
    you: 'You',
    loading: 'Loading…',
    invite: 'Invite',
    inviteHint: 'Have them scan it with the iPhone Camera, or send them the link. Valid for a week; they need the Tasks app.',
    share: 'Send the link',
    shareText: (name: string) => `Join the “${name}” basket on Tasks:`,
    copied: 'Link copied',
    onlyOwner: 'Only whoever created it can invite.',
    remove: 'Remove',
    confirm: 'Sure?',
    removed: (name: string) => `${name} is no longer in the basket. Earlier invitations no longer work.`,
    rename: 'Name',
    leave: 'Leave the basket',
    leaveConfirm: 'Tap again to leave',
    leaveNote: (owner: boolean) =>
      owner ? 'If you leave, it passes to whoever has been in it longest; if nobody is left, it’s deleted.' : 'It disappears from your devices; the others keep it.',
    left: (name: string) => `You left “${name}”.`,
  },
} as const

async function shareLink(text: string, url: string): Promise<boolean> {
  try {
    if (isNative) {
      const { Share } = await import('@capacitor/share')
      await Share.share({ text, url })
      return true
    }
    if (navigator.share) {
      await navigator.share({ text, url })
      return true
    }
  } catch (error) {
    // Cerrar la hoja sin elegir destino no es un error.
    if (error instanceof Error && /cancel|abort/i.test(`${error.name} ${error.message}`)) return true
  }
  return false
}

/** Una cesta compartida: quién está, invitar (QR y enlace), cambiarle el nombre y salir. */
export function BasketShareSheet({ basket, onClose }: { basket: SharedBasket; onClose: () => void }) {
  const copy = useCopy(COPY)
  const sync = useSync()
  const dispatch = useDispatch()
  const toast = useToast()
  const [members, setMembers] = useState<MemberView[] | null>(null)
  const [invitation, setInvitation] = useState<Invitation | null>(null)
  const [confirming, setConfirming] = useState<string | null>(null)
  const [edit, setEdit] = useState(() => startEdit({ name: basket.name }))
  // Quién manda lo dice el servidor: si el dueño se fue, el más antiguo pasa a serlo.
  const me = members?.find((member) => member.you)
  const owner = me ? me.role === 'owner' : basket.link.owner
  // Quién está, en un texto: hasta saberlo, `undefined`; vacío si no se ha podido leer.
  const present = members?.map((member) => member.id).join(' ')

  // Otro le ha cambiado el nombre (o ha llegado el de una recién compartida): se ve, salvo que se esté escribiendo aquí.
  useEffect(() => setEdit((current) => followed(current, { name: basket.name })), [basket.name])

  useEffect(() => {
    if (me && (me.role === 'owner') !== basket.link.owner) dispatch({ type: 'basket/owner', id: basket.id, owner: me.role === 'owner' })
  }, [me, basket.id, basket.link.owner, dispatch])

  useEffect(() => {
    sync
      .basketMembers(basket.id)
      .then(setMembers)
      .catch(() => setMembers([]))
  }, [basket.id])

  // Espera a saber quién está: la guardada puede no valer ya, y sería mandar un enlace roto.
  useEffect(() => {
    if (!owner || present === undefined) return
    let cancelled = false
    const ids = present ? present.split(' ') : []
    const kept = keptInvite(basket.id, ids, Date.now())
    setInvitation(kept)
    if (kept) return
    sync
      .inviteBasket(basket.id)
      .then((next) => {
        // También con el panel ya cerrado: está pedida, y sirve para la próxima vez.
        keepInvite(basket.id, next, ids, Date.now())
        if (!cancelled) setInvitation(next)
      })
      .catch((error: unknown) => !cancelled && toast({ message: errorText(error), tone: 'error' }))
    return () => {
      cancelled = true
    }
    // Una invitación por apertura del panel: rehacerla al cambiar la conexión sería gastar.
  }, [basket.id, owner, present])

  const send = async () => {
    if (!invitation) return
    const url = joinWebUrl(invitation)
    if (await shareLink(copy.shareText(basket.name), url)) return
    await navigator.clipboard?.writeText(`${copy.shareText(basket.name)} ${url}`).catch(() => undefined)
    toast({ message: copy.copied })
  }

  const remove = async (member: MemberView) => {
    if (confirming !== member.id) return setConfirming(member.id)
    setConfirming(null)
    try {
      await sync.removeBasketMember(basket.id, member.id)
      haptic('warning')
      toast({ message: copy.removed(member.name) })
      // Echar a alguien anula las invitaciones: sin él en la lista, se pide otra.
      forgetInvite(basket.id)
      setInvitation(null)
      setMembers((current) => current?.filter((item) => item.id !== member.id) ?? null)
    } catch (error) {
      toast({ message: errorText(error), tone: 'error' })
    }
  }

  const leave = async () => {
    if (confirming !== 'leave') return setConfirming('leave')
    try {
      await sync.leaveBasket(basket.id)
      toast({ message: copy.left(basket.name) })
      onClose()
    } catch (error) {
      toast({ message: errorText(error), tone: 'error' })
    }
  }

  const rename = () => {
    const name = changesOf(edit).name?.trim()
    if (name) dispatch({ type: 'basket/rename', id: basket.id, name })
    setEdit(startEdit({ name: name || basket.name }))
  }

  // Bajar el panel por el asa no le quita el foco al campo: lo escrito se guarda aquí, como en los demás paneles.
  const close = () => {
    rename()
    onClose()
  }

  return (
    <Sheet screen="basket-share" className="sheet--over" open onClose={close} title={basket.name}>
      <SettingsSheetTitle>{basket.name}</SettingsSheetTitle>

      <label className="link-label" htmlFor="basket-rename">
        {copy.rename}
      </label>
      <input
        id="basket-rename"
        className="link-field"
        value={edit.value.name}
        maxLength={MAX_BASKET_NAME}
        onChange={(event) => setEdit(edited(edit, { name: event.target.value }))}
        onBlur={rename}
        onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
      />

      <h3 className="link-label">{copy.invite}</h3>
      {owner ? (
        <div className="link-qr">
          <div className="link-qr__frame">
            {invitation ? <QrCode value={joinAppUrl(invitation)} label={copy.invite} size={180} /> : <span className="link-qr__wait link-qr__wait--small">{copy.loading}</span>}
          </div>
          <p className="sheet__note">{copy.inviteHint}</p>
          <button type="button" className="sheet__primary" disabled={!invitation} onClick={() => void send()}>
            {copy.share}
          </button>
        </div>
      ) : (
        <p className="sheet__note">{copy.onlyOwner}</p>
      )}

      <h3 className="link-label">{copy.members}</h3>
      <div className="group__card">
        {members === null && <p className="link-member">{copy.loading}</p>}
        {members?.map((member) => (
          <div key={member.id} className="link-member">
            <span className="link-member__dot" aria-hidden="true">
              {member.name.slice(0, 1).toUpperCase()}
            </span>
            <span className="link-member__text">
              <span className="link-member__name">{member.you ? `${member.name} · ${copy.you}` : member.name}</span>
              {member.role === 'owner' && <span className="link-member__meta">{copy.owner}</span>}
            </span>
            {owner && !member.you && (
              <button type="button" className="link-member__remove" onClick={() => void remove(member)}>
                {confirming === member.id ? copy.confirm : copy.remove}
              </button>
            )}
          </div>
        ))}
      </div>

      <button type="button" className={`group__row group__row--danger link-unlink ${confirming === 'leave' ? 'is-confirming' : ''}`} onClick={() => void leave()}>
        {confirming === 'leave' ? copy.leaveConfirm : copy.leave}
      </button>
      <p className="sheet__note">{copy.leaveNote(owner)}</p>
    </Sheet>
  )
}
