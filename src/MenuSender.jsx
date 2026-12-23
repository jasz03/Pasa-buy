import React, { useRef, useState } from 'react'
import { Camera, Images } from 'lucide-react'
import { receiptJpeg } from './OpsRequests'
import { send } from './net'
import { menuPhotos } from '../shared/requests'

// Photos are sent one by one, so weak signal repeats one photo and not all of them.
// Lives in the trip, not in the chat, so closing the chat never loses a photo.
export function useMenuPhotos(r, refresh) {
  const [queue, setQueue] = useState([])
  const line = useRef(Promise.resolve())
  const change = (key, values) =>
    setQueue((all) => all.map((x) => (x.key === key ? { ...x, ...values } : x)))
  const drop = (key) => setQueue((all) => all.filter((x) => x.key !== key))
  function start(photo) {
    change(photo.key, { error: '' })
    line.current = line.current.then(async () => {
      try {
        photo.data ??= await receiptJpeg(photo.file, 1600, menuPhotos.size)
        change(photo.key, { data: photo.data })
        await send('requests/' + r.id + '/menu-photo', { photo: photo.data })
        await refresh()
        drop(photo.key)
      } catch (e) {
        change(photo.key, { error: e.message })
      }
    })
  }
  const left = menuPhotos.count - (r.menuPhotos?.length ?? 0) - queue.length
  function add(files) {
    const photos = [...files]
      .slice(0, Math.max(0, left))
      .map((file) => ({ key: Math.random(), file, error: '' }))
    setQueue((all) => [...all, ...photos])
    photos.forEach(start)
  }
  return { queue, left, add, start, drop }
}

function FileButton({ icon: Icon, children, add, ...input }) {
  return (
    <label className="soft photoField">
      <Icon size={20} /> {children}
      <input
        type="file"
        accept="image/*"
        {...input}
        onChange={(e) => {
          add(e.target.files)
          // The same photo can be chosen again.
          e.target.value = ''
        }}
      />
    </label>
  )
}

export function MenuSender({ photos: { queue, left, add, start, drop } }) {
  return (
    <section className="menuSender stack" aria-label="Send menu photos">
      {left > 0 ? (
        <div className="pair">
          <FileButton icon={Camera} add={add} capture="environment">
            Photo of menu
          </FileButton>
          <FileButton icon={Images} add={add} multiple>
            From gallery
          </FileButton>
        </div>
      ) : (
        <small>You can send up to {menuPhotos.count} menu photos.</small>
      )}
      {queue.map((photo) => (
        <div className="photoWaiting" key={photo.key} data-failed={!!photo.error}>
          {photo.data && <img src={'data:image/jpeg;base64,' + photo.data} alt="" />}
          {photo.error ? (
            <>
              <p role="alert">Not sent. {photo.error}</p>
              <button type="button" className="soft" onClick={() => start(photo)}>
                Retry
              </button>
              <button type="button" className="link" onClick={() => drop(photo.key)}>
                Remove
              </button>
            </>
          ) : (
            <p role="status">Sending photo…</p>
          )}
        </div>
      ))}
    </section>
  )
}
