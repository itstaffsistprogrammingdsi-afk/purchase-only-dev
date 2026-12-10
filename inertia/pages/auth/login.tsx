import { Alert, Button, Input } from 'antd'
import { LockKeyhole, UserRound } from 'lucide-react'
import { Form } from '@adonisjs/inertia/react'
import { usePage } from '@inertiajs/react'
import AuthLayout from '~/layouts/auth'

export default function Login() {
  const { flash } = usePage()

  return (
    <>
      <div className="login-heading">
        <p className="login-heading__eyebrow">Masuk ke ruang kerja</p>
        <h1 className="login-heading__title">Purchase App</h1>
        <p className="login-heading__description">
          Gunakan akun sistem yang sudah terdaftar. Hubungi superadmin jika akses belum aktif.
        </p>
      </div>

      {flash.error && (
        <Alert
          type="error"
          showIcon
          message="Tidak bisa masuk"
          description={flash.error}
          className="login-alert"
        />
      )}

      <Form route="session.store">
        {({ errors, processing }) => (
          <div className="login-form">
            <div className="field">
              <label className="field__label" htmlFor="username">
                Username
              </label>
              <Input
                id="username"
                name="username"
                size="large"
                prefix={<UserRound size={17} aria-hidden="true" />}
                autoComplete="username"
                autoCapitalize="none"
                autoFocus
                aria-invalid={errors.username ? 'true' : 'false'}
                aria-describedby={errors.username ? 'username-error' : undefined}
                placeholder="Username akun"
              />
              {errors.username && (
                <span className="field__error" id="username-error">
                  {errors.username}
                </span>
              )}
            </div>

            <div className="field">
              <label className="field__label" htmlFor="password">
                Password
              </label>
              <Input.Password
                id="password"
                name="password"
                size="large"
                prefix={<LockKeyhole size={17} aria-hidden="true" />}
                autoComplete="current-password"
                aria-invalid={errors.password ? 'true' : 'false'}
                aria-describedby={errors.password ? 'password-error' : undefined}
                placeholder="Password akun"
              />
              {errors.password && (
                <span className="field__error" id="password-error">
                  {errors.password}
                </span>
              )}
            </div>

            <Button
              type="primary"
              htmlType="submit"
              size="large"
              block
              loading={processing}
              className="login-form__submit"
            >
              {processing ? 'Memeriksa akun…' : 'Masuk'}
            </Button>
          </div>
        )}
      </Form>
    </>
  )
}

Login.layout = [AuthLayout]
